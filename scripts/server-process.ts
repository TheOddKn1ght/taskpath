import { dirname } from 'node:path';

// Launch a real production process without inheriting credentials or external integrations.
export async function startServer(command: string[], databasePath: string) {
  const child = Bun.spawn(command, {
    cwd: dirname(databasePath),
    env: {
      HOST: '127.0.0.1',
      PORT: '0',
      DATABASE_PATH: databasePath,
      TASKPATH_TIMEZONE: 'UTC',
      NODE_ENV: 'production',
    },
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const timeout = setTimeout(() => child.kill('SIGKILL'), 10_000);
  try {
    let output = '';
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    while (!output.includes('\n')) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`Server exited before startup (${await child.exited})`);
      output += decoder.decode(value, { stream: true });
    }
    reader.releaseLock();
    const origin = output.match(/^Taskpath is ready at (http:\/\/127\.0\.0\.1:\d+)\//)?.[1];
    if (!origin) throw new Error('Expected a loopback server URL');
    const health = await fetch(origin + '/healthz', { redirect: 'error' });
    if (!health.ok || !(await health.json()).ok) throw new Error('Server health check failed');
    return {
      origin,
      pid: child.pid,
      async stop() {
        child.kill('SIGTERM');
        const force = setTimeout(() => child.kill('SIGKILL'), 5000);
        const code = await child.exited;
        clearTimeout(force);
        if (code !== 0) throw new Error(`Server exited with code ${code}`);
      },
    };
  } catch (error) {
    child.kill('SIGKILL');
    await child.exited;
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
