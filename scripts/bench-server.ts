import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createVault, decryptEnvelope, encryptChange } from '../public/crypto';
import type { SyncResult } from '../public/types';
import { AuthManager } from '../src/auth';
import { Store } from '../src/store';
import { compileServer, executable } from './build-server';
import { seedQaWorkspace } from './qa-seed';
import { startServer } from './server-process';

const clients = 8;
const warmup = 50;
const cycles = 200;
const rounds = Number(process.argv[2] ?? 8);
if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('Expected a positive round count');

async function prepare(path: string) {
  const store = new Store(':memory:', undefined, 'UTC');
  try {
    const auth = new AuthManager(store.db);
    const { userId, token } = auth.createInvitation();
    const { config, key, credential } = await createVault(crypto.randomUUID());
    const session = await auth.setup(userId, token, config, credential);
    const cookie = auth.cookie(session.token, session.maxAge, false).split(';')[0];
    const workspaceKey = config.vaultId;
    const epoch = Date.now() - 86400000;
    await seedQaWorkspace({ store, userId, key, vaultId: workspaceKey, now: () => epoch });
    // Export one complete SQLite image, independent of WAL sidecars.
    store.db.query('VACUUM INTO ?').run(path);
    const { rows } = store.syncBoard(userId);
    // Each client updates its own task. Reuse identical ciphertext across fresh database copies.
    const writes = await Promise.all(
      rows.slice(0, clients).map(async (row) => {
        const task = await decryptEnvelope(key, workspaceKey, row);
        const edits = [];
        for (let i = 1; i <= warmup + cycles; i++) {
          const editedAt = new Date(epoch + i).toISOString();
          const changeId = crypto.randomUUID();
          const change = await encryptChange(key, workspaceKey, {
            changeId,
            editedAt,
            task: { ...task, updatedAt: editedAt, title: 'Edit ' + i },
          });
          edits.push({ changeId, body: JSON.stringify({ workspaceKey, changes: [change] }) });
        }
        return edits;
      }),
    );
    if (writes.length !== clients) throw new Error('Too few tasks in QA workspace');
    return { userId, cookie, workspaceKey, writes, rowCount: rows.length };
  } finally {
    store.close();
  }
}

function commandOutput(command: string[]) {
  const result = Bun.spawnSync(command);
  if (!result.success) throw new Error(result.stderr.toString() || command.join(' ') + ' failed');
  return result.stdout.toString().trim();
}
const ticks = process.platform === 'linux' ? Number(commandOutput(['getconf', 'CLK_TCK'])) : 0;
function sample(pid: number) {
  // Read only the server PID. Linux ps rounds CPU time to whole seconds.
  if (process.platform === 'linux') {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1)!.split(' ');
    const rss = readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)/m);
    if (!rss) throw new Error('Missing VmRSS');
    return { rssMiB: Number(rss[1]) / 1024, cpu: (Number(stat[11]) + Number(stat[12])) / ticks };
  }
  if (process.platform !== 'darwin') throw new Error('Server metrics require macOS or Linux');
  const [rss, time] = commandOutput(['ps', '-p', String(pid), '-o', 'rss=,time=']).split(/\s+/);
  const cpu = time.split(':').reduce((seconds, value) => seconds * 60 + Number(value), 0);
  return { rssMiB: Number(rss) / 1024, cpu };
}

async function trial(command: string[], path: string, data: Awaited<ReturnType<typeof prepare>>) {
  const start = performance.now();
  const server = await startServer(command, path);
  const startupMs = performance.now() - start;
  try {
    const signal = AbortSignal.timeout(120_000);
    const idleMiB = sample(server.pid).rssMiB;
    const url = server.origin + '/api/sync';
    const headers = {
      origin: server.origin,
      cookie: data.cookie,
      'content-type': 'application/json',
      'x-taskpath-sync': '2',
      'x-taskpath-user': data.userId,
    };
    const durations: number[] = [];
    async function request(target: string, body?: string) {
      const started = performance.now();
      const response = await fetch(target, {
        method: body ? 'POST' : 'GET',
        headers,
        body,
        signal,
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`Sync failed (${response.status})`);
      const result: SyncResult = await response.json();
      durations.push(performance.now() - started);
      if (result.workspaceKey !== data.workspaceKey || result.protocol !== 2)
        throw new Error('Unexpected sync response');
      return result;
    }
    const batch = (offset: number, count: number) =>
      Promise.all(
        data.writes.map(async (edits) => {
          for (let i = offset; i < offset + count; i++) {
            const page = await request(url);
            if (page.rows.length !== data.rowCount || page.hasMore || !page.cursor)
              throw new Error('Incomplete board');
            const edit = edits[i];
            const saved = await request(url, edit.body);
            if (
              saved.conflicts ||
              saved.acknowledged[0] !== edit.changeId ||
              saved.rows[0]?.changeId !== edit.changeId
            )
              throw new Error('Edit was not saved');
            let cursor = page.cursor;
            for (let poll = 0; poll < 8; poll++) {
              const delta = await request(url + '?cursor=' + cursor);
              if (
                !delta.cursor ||
                (poll === 0 && !delta.rows.some((row) => row.changeId === edit.changeId))
              )
                throw new Error('Missing incremental update');
              cursor = delta.cursor;
            }
          }
        }),
      );
    await batch(0, warmup);
    durations.length = 0;
    const before = sample(server.pid);
    const began = performance.now();
    await batch(warmup, cycles);
    const elapsed = performance.now() - began;
    const after = sample(server.pid);
    if (!(after.cpu > before.cpu && idleMiB > 0 && after.rssMiB > 0))
      throw new Error('Invalid server CPU or memory sample');
    durations.sort((a, b) => a - b);
    const n = durations.length;
    return {
      startupMs,
      idleMiB,
      loadedMiB: after.rssMiB,
      cpuUsPerRequest: ((after.cpu - before.cpu) * 1e6) / n,
      requestsPerSecond: (n * 1000) / elapsed,
      p50Ms: durations[Math.ceil(n * 0.5) - 1],
      p95Ms: durations[Math.ceil(n * 0.95) - 1],
    };
  } finally {
    await server.stop();
  }
}

const dir = mkdtempSync(join(tmpdir(), 'taskpath-bench-'));
try {
  const template = join(dir, 'seed.sqlite');
  const jit = join(dir, 'taskpath-jit');
  await compileServer('jit', jit);
  const data = await prepare(template);
  const entry = resolve(import.meta.dir, '../src/server.ts');
  const variants = [
    { name: 'source', command: [process.execPath, '--no-env-file', 'run', entry] },
    { name: 'smol', command: [process.execPath, '--no-env-file', '--smol', 'run', entry] },
    { name: 'jit', command: [jit] },
    { name: 'aot', command: [executable] },
  ];
  console.log({
    bun: Bun.version,
    platform: process.platform,
    arch: process.arch,
    clients,
    tasks: data.rowCount,
    warmup,
    cycles,
    rounds,
  });
  type Result = Awaited<ReturnType<typeof trial>>;
  const results: Record<string, Result[]> = {};
  for (const { name, command } of variants) {
    results[name] = [];
    // Exclude the first launch of each executable, including OS code signature checks.
    const server = await startServer(command, join(dir, name + '.sqlite'));
    await server.stop();
  }
  for (let round = 0; round < rounds; round++) {
    for (const { name, command } of variants) {
      const path = join(dir, `${name}-${round}.sqlite`);
      copyFileSync(template, path);
      const result = await trial(command, path, data);
      console.log(JSON.stringify({ name, round: round + 1, ...result }));
      results[name].push(result);
    }
    variants.push(variants.shift()!);
  }
  function median(values: number[]) {
    values.sort((a, b) => a - b);
    return (
      (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2
    );
  }
  console.log('Medians');
  console.table(
    Object.fromEntries(
      Object.entries(results).map(([name, runs]) => [
        name,
        Object.fromEntries(
          (Object.keys(runs[0]) as (keyof Result)[]).map((key) => [
            key,
            Number(median(runs.map((run) => run[key])).toFixed(3)),
          ]),
        ),
      ]),
    ),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
