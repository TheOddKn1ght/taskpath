import { test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

type IsolatedServer = { url: string; stop: () => Promise<void> };

// WebKit's emulated offline mode rejects reloads before even a static service
// worker can answer. Take down a private origin to exercise the cached shell.
export const offlineTest = test.extend<{
  isolatedServer: IsolatedServer | undefined;
  disconnect: () => Promise<void>;
}>({
  isolatedServer: async ({ browserName }, use) => {
    if (browserName !== 'webkit') return use(undefined);
    const child = spawn('bun', ['tests/browser-server.ts'], {
      env: { ...process.env, QA_ASSETS: 'built', QA_PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const exited = once(child, 'exit');
    const stop = async () => {
      if (child.exitCode === null && !child.signalCode) child.kill();
      await exited;
    };
    try {
      for await (const line of createInterface({ input: child.stdout })) {
        const url = line.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
        if (url) return await use({ url, stop });
      }
      throw new Error('Isolated browser server exited before startup');
    } finally {
      await stop();
    }
  },
  baseURL: async ({ baseURL, isolatedServer }, use) => use(isolatedServer?.url ?? baseURL),
  disconnect: async ({ context, isolatedServer }, use) =>
    use(isolatedServer?.stop ?? (() => context.setOffline(true))),
});
