import { $ } from 'bun';
import { resolve } from 'node:path';

export const executable = resolve(import.meta.dir, '../dist/taskpath');

export async function compileServer(mode: 'aot' | 'jit', output: string) {
  const flags = [
    '--root',
    '.',
    '--asset',
    'dist/public',
    // Let Bun remove the source loader, browser bundler and native CSS tools.
    '--define',
    'Bun.isStandaloneExecutable=true',
    '--external',
    'tailwindcss',
    '--external',
    '@tailwindcss/oxide',
  ];
  if (mode === 'jit')
    flags.push('--no-aot', '--no-compile-autoload-dotenv', '--no-compile-autoload-bunfig');
  await $`${process.execPath} compile ${flags} src/server.ts --outfile ${output}`.cwd(
    resolve(import.meta.dir, '..'),
  );
}

if (import.meta.main) await compileServer('aot', executable);
