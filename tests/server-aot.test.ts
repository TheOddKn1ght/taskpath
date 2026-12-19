import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { encryptChange } from '../public/crypto';
import { compileServer } from '../scripts/build-server';
import { startServer } from '../scripts/server-process';
import { BUILD_MANIFEST } from '../src/client-release';
import { Store } from '../src/store';
import { fixture, testUserId } from './auth-helpers';
import { ClientStore } from './client-helpers';

const built = resolve(import.meta.dir, '../dist/public');
const hasBuild = await Bun.file(join(built, BUILD_MANIFEST)).exists();

test.skipIf(!hasBuild || !Bun.semver.satisfies(Bun.version, '>=1.5.0'))(
  'standalone server serves its embedded release and persists authenticated encrypted changes',
  async () => {
    const directory = mkdtempSync(join(tmpdir(), 'taskpath-aot-'));
    const executable = join(directory, 'taskpath');
    const database = join(directory, 'vault.sqlite');
    try {
      await compileServer('aot', executable);
      const { store, vault } = await fixture(database);
      store.close();
      const device = new ClientStore();
      device.create({ title: 'Private task' });
      const workspaceKey = vault.config.vaultId;
      const change = await encryptChange(vault.key, workspaceKey, device.record.pending[0]);
      const { origin, stop } = await startServer([executable], database);
      try {
        for (const [path, name] of [
          ['/', 'index.html'],
          ['/sw.js', 'sw.js'],
        ]) {
          const response = await fetch(origin + path);
          expect(response.status).toBe(200);
          expect(await response.text()).toBe(await Bun.file(join(built, name)).text());
        }
        expect((await fetch(origin + '/api/sync')).status).toBe(401);
        const post = (path: string, body: unknown, cookie = '') =>
          fetch(origin + path, {
            method: 'POST',
            headers: { origin, cookie, 'content-type': 'application/json', 'x-taskpath-sync': '2' },
            body: JSON.stringify(body),
          });
        const login = await post('/api/auth/login', {
          userId: testUserId,
          credential: vault.credential,
          revision: vault.config.revision,
        });
        expect(login.status).toBe(200);
        const cookie = login.headers.get('set-cookie')!.split(';')[0];
        const synced = await post('/api/sync', { workspaceKey, changes: [change] }, cookie);
        expect(synced.status).toBe(200);
        expect((await synced.json()).acknowledged).toEqual([change.changeId]);
      } finally {
        await stop();
      }
      const reopened = new Store(database);
      try {
        expect(reopened.syncBoard(testUserId).rows).toEqual([change]);
      } finally {
        reopened.close();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  },
  15_000,
);
