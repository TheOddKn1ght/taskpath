import { serverRoutes } from './router';
import { assetEncoding, compressAsset } from './asset-encoding';
import { clientAsset } from './client-assets';
import type { Server } from 'bun';
import { Realtime, type RealtimeData } from './realtime';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import {
  BUILD_MANIFEST,
  SOURCE_DIRECTORY,
  sourceRelease,
  releaseForDirectory,
} from './client-release';
import { AuthManager } from './auth';
import { InputError, Store, object } from './store';
import { PushService } from './push';
import { TelegramAdmin, telegramConfig } from './telegram';
import { FileRepository } from './db/files';
import {
  decodeFile,
  fileEnvelope,
  fileQuota,
  FILE_TRANSFER_MAX,
  FILE_HEADER_MAX,
} from '../public/file-format';
import { validId } from '../public/crypto';
const assets = new Map<string, [string, string]>([
  ['/auto-lock-settings.js', ['auto-lock-settings.js', 'text/javascript; charset=utf-8']],
  ['/auto-lock.js', ['auto-lock.js', 'text/javascript; charset=utf-8']],
  ['/task-history.js', ['task-history.js', 'text/javascript; charset=utf-8']],
  ['/api.js', ['api.js', 'text/javascript; charset=utf-8']],
  ['/api-client.js', ['api-client.js', 'text/javascript; charset=utf-8']],
  ['/file-format.js', ['file-format.js', 'text/javascript; charset=utf-8']],
  ['/file-crypto.js', ['file-crypto.js', 'text/javascript; charset=utf-8']],
  ['/file-persistence.js', ['file-persistence.js', 'text/javascript; charset=utf-8']],
  ['/file-sync.js', ['file-sync.js', 'text/javascript; charset=utf-8']],
  ['/file-client.js', ['file-client.js', 'text/javascript; charset=utf-8']],

  ['/picker-model.js', ['picker-model.js', 'text/javascript; charset=utf-8']],
  ['/calendar-model.js', ['calendar-model.js', 'text/javascript; charset=utf-8']],
  ['/stats.js', ['stats.js', 'text/javascript; charset=utf-8']],
  ['/router.js', ['router.js', 'text/javascript; charset=utf-8']],
  ['/time-tracking.js', ['time-tracking.js', 'text/javascript; charset=utf-8']],
  ['/errors.js', ['errors.js', 'text/javascript; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/login', ['index.html', 'text/html; charset=utf-8']],
  ['/crypto.js', ['crypto.js', 'text/javascript; charset=utf-8']],
  ['/persistence.js', ['persistence.js', 'text/javascript; charset=utf-8']],
  ['/markdown.js', ['markdown.js', 'text/javascript; charset=utf-8']],
  ['/vendor/marked.js', ['vendor/marked.js', 'text/javascript; charset=utf-8']],
  ['/tags.js', ['tags.js', 'text/javascript; charset=utf-8']],
  ['/search.js', ['search.js', 'text/javascript; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/dates.js', ['dates.js', 'text/javascript; charset=utf-8']],
  ['/snooze.js', ['snooze.js', 'text/javascript; charset=utf-8']],
  ['/theme.js', ['theme.js', 'text/javascript; charset=utf-8']],
  ['/comic-neue-400.woff2', ['comic-neue-400.woff2', 'font/woff2']],
  ['/comic-neue-700.woff2', ['comic-neue-700.woff2', 'font/woff2']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
  ['/offline-shell', ['index.html', 'text/html; charset=utf-8']],
  ['/login-shell', ['index.html', 'text/html; charset=utf-8']],
  ['/sw.js', ['sw.js', 'text/javascript; charset=utf-8']],
  ['/offline.js', ['offline.js', 'text/javascript; charset=utf-8']],
  ['/offline-model.js', ['offline-model.js', 'text/javascript; charset=utf-8']],
  ['/export-markdown.js', ['export-markdown.js', 'text/javascript; charset=utf-8']],
  ['/realtime.js', ['realtime.js', 'text/javascript; charset=utf-8']],
  ['/manifest.webmanifest', ['manifest.webmanifest', 'application/manifest+json']],
  ['/icon-192.png', ['icon-192.png', 'image/png']],
  ['/icon-512.png', ['icon-512.png', 'image/png']],
  ['/apple-touch-icon.png', ['apple-touch-icon.png', 'image/png']],
]);
for (const theme of [
  'light',
  'dark',
  'gruvbox-light',
  'gruvbox-dark',
  'nord',
  'catppuccin',
  'rose-pine',
  'midnight',
  'plum',
  'ocean',
  'sand',
  'lavender',
  'ice',
  'mint',
  'blush',
  'paper',
  'ember',
  'forest',
  'graphite',
  'apricot',
  'matcha',
  'periwinkle',
  'linen',
  'twilight',
  'aubergine',
  'espresso',
  'aurora',
  'high-contrast-light',
  'high-contrast-dark',
]) {
  for (const [file, type] of [
    ['favicon.svg', 'image/svg+xml'],
    ['manifest.webmanifest', 'application/manifest+json'],
    ['icon-192.png', 'image/png'],
    ['icon-512.png', 'image/png'],
    ['apple-touch-icon.png', 'image/png'],
  ]) {
    const path = `themes/${theme}/${file}`;
    assets.set('/' + path, [path, type]);
  }
}

// Bun's bundled JIT puts public/ beside the entry point. AOT preserves the source tree.
const builtDirectory =
  Bun.isStandaloneExecutable && existsSync(resolve(import.meta.dir, 'public', BUILD_MANIFEST))
    ? resolve(import.meta.dir, 'public')
    : resolve(import.meta.dir, '../dist/public');

export function createHandler(
  store: Store,
  auth = new AuthManager(store.db),
  publicOrigin?: string,
  realtime?: Realtime,
  assetDirectory = process.env.NODE_ENV === 'production' ? builtDirectory : SOURCE_DIRECTORY,
  push = new PushService(store),
  quota = fileQuota(process.env.TASKPATH_FILE_QUOTA_MB),
  trustProxy = process.env.TASKPATH_TRUST_PROXY === '1',
) {
  const fixedRelease =
    resolve(assetDirectory) === SOURCE_DIRECTORY ? null : releaseForDirectory(assetDirectory);
  const compressed = new Map<string, Uint8Array<ArrayBuffer>>();
  const files = new FileRepository(store.orm, quota);
  const trustedOrigin = publicOrigin ? new URL(publicOrigin) : null;
  if (
    trustedOrigin &&
    (!['http:', 'https:'].includes(trustedOrigin.protocol) ||
      trustedOrigin.pathname !== '/' ||
      trustedOrigin.search ||
      trustedOrigin.hash ||
      trustedOrigin.username ||
      trustedOrigin.password)
  )
    throw new Error('TASKPATH_ORIGIN must be an HTTP(S) origin.');
  const headers = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  };
  const json = (value: unknown, status = 200, extra = {}) =>
    Response.json(value, { status, headers: { ...headers, ...extra } });
  return async (request: Request, server?: Pick<Server<RealtimeData>, 'upgrade' | 'requestIP'>) => {
    try {
      const url = new URL(request.url),
        path = url.pathname;
      const route = serverRoutes.match(path);
      const origin = trustedOrigin?.origin || url.origin;
      const secure = origin.startsWith('https:');
      const read = ['GET', 'HEAD'].includes(request.method);
      if (
        !read &&
        (request.headers.get('origin') !== origin ||
          request.headers.get('sec-fetch-site') === 'cross-site')
      )
        throw new InputError('Cross-origin requests are not allowed.', 403);
      const fileUpload = route?.name === 'files' && request.method === 'PUT';
      if (
        !read &&
        request.headers.get('content-type')?.split(';')[0] !==
          (fileUpload ? 'application/octet-stream' : 'application/json')
      )
        throw new InputError(
          fileUpload ? 'Use application/octet-stream.' : 'Use application/json.',
          415,
        );
      const readBody = async (
        limit: number,
        userId?: string,
        tooLarge = (_size: number) => new InputError('Request is too large.', 413),
      ) => {
        const declared = Number(request.headers.get('content-length'));
        if (declared > limit) throw tooLarge(declared);
        const chunks: Uint8Array[] = [];
        let size = 0;
        const reader = request.body?.getReader();
        if (reader)
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) {
              await reader.cancel();
              throw tooLarge(size);
            }
            chunks.push(value);
          }
        if (userId && auth.identity(request, secure) !== userId)
          throw new InputError('Sign in again.', 401);
        return Buffer.concat(chunks, size);
      };
      const body = async (userId?: string) => {
        const bytes = await readBody(route?.name === 'sync' ? 2 * 1024 * 1024 : 32768, userId);
        try {
          return object(JSON.parse(bytes.toString()));
        } catch (error) {
          if (error instanceof InputError) throw error;
          throw new InputError('Invalid JSON.');
        }
      };
      const forwarded = trustProxy && trustedOrigin ? request.headers.get('x-real-ip') : null;
      const client =
        forwarded && isIP(forwarded)
          ? forwarded
          : server?.requestIP(request)?.address || 'direct-client';
      if (route?.name === 'health' && read) return json({ ok: true });
      if (route?.name === 'authConfig' && read)
        return json({ config: auth.configuration(url.searchParams.get('userId') || '') });
      if (route?.name === 'authStatus' && read) {
        const userId = auth.identity(request, secure);
        return json({ enabled: true, authenticated: Boolean(userId), userId });
      }
      if (route?.name === 'authSetup' && request.method === 'POST') {
        const data = await body();
        if (Object.keys(data).some((k) => !['userId', 'token', 'config', 'credential'].includes(k)))
          throw new InputError('Unsupported setup payload.');
        if (typeof data.userId !== 'string' || typeof data.credential !== 'string')
          throw new InputError('Invalid setup payload.');
        const session = await auth.setup(data.userId, data.token, data.config, data.credential);
        return json({ ok: true }, 201, {
          'Set-Cookie': auth.cookie(session.token, session.maxAge, secure),
        });
      }
      if (route?.name === 'authLogin' && request.method === 'POST') {
        const data = await body();
        if (Object.keys(data).some((k) => !['userId', 'credential', 'revision'].includes(k)))
          throw new InputError('Use the encrypted login protocol.');
        if (
          typeof data.userId !== 'string' ||
          typeof data.credential !== 'string' ||
          typeof data.revision !== 'number'
        )
          throw new InputError('Invalid login payload.');
        const session = await auth.login(client, data.userId, data.credential, data.revision);
        return json({ ok: true }, 200, {
          'Set-Cookie': auth.cookie(session.token, session.maxAge, secure),
        });
      }
      // Every shell is public and contains no task data. Unlock happens in the page.
      const shell = ['home', 'login', 'offlineShell', 'loginShell'].includes(route?.name || '');
      if (read && (shell || route?.name === 'worker' || route?.name === 'asset')) {
        const release = fixedRelease || sourceRelease(),
          assetVersion = release.version;
        const assetPath = path.startsWith(`/assets/${assetVersion}/`)
          ? path.slice(`/assets/${assetVersion}`.length)
          : path;
        if (
          assets.has(assetPath) &&
          (shell || route?.name === 'worker' || path.startsWith(`/assets/${assetVersion}/`))
        ) {
          const [file, type] = assets.get(assetPath)!;
          if (release.assets && !release.assets.has(file))
            return new Response(request.method === 'HEAD' ? null : 'Not found', {
              status: 404,
              headers,
            });
          const socketOrigin = origin.replace(/^http/, 'ws');
          const versioned = path.startsWith(`/assets/${assetVersion}/`);
          // Only public text assets are compressed/cached; authenticated APIs
          // and private file responses retain no-store and their existing body.
          const compressible =
            !!fixedRelease && versioned && /(?:javascript|css|svg|json|manifest)/.test(type);
          const encoding = compressible
            ? assetEncoding(request.headers.get('accept-encoding'))
            : null;
          let body = await clientAsset(assetDirectory, file, release);
          if (encoding) {
            const key = file + ':' + encoding;
            let bytes = compressed.get(key);
            if (!bytes) {
              bytes = new Uint8Array(
                compressAsset(
                  typeof body === 'string'
                    ? new TextEncoder().encode(body)
                    : body instanceof Blob
                      ? new Uint8Array(await body.arrayBuffer())
                      : body,
                  encoding,
                ),
              );
              compressed.set(key, bytes);
            }
            body = bytes;
          }
          return new Response(request.method === 'HEAD' ? null : body, {
            headers: {
              ...headers,
              'Content-Type': type,
              ...(versioned ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {}),
              ...(compressible ? { Vary: 'Accept-Encoding' } : {}),
              ...(encoding ? { 'Content-Encoding': encoding } : {}),
              'Content-Security-Policy': headers['Content-Security-Policy'].replace(
                "connect-src 'self'",
                `connect-src 'self' ${socketOrigin}`,
              ),
            },
          });
        }
      }
      const userId = auth.identity(request, secure);
      if (!userId)
        return json(
          { error: 'Sign in to sync. Encrypted pending changes remain on this device.' },
          401,
        );
      if (
        request.headers.get('x-taskpath-user') &&
        request.headers.get('x-taskpath-user') !== userId
      )
        return json({ error: 'Another account is signed in. Unlock this account to sync.' }, 401);
      if (route?.name === 'files' || route?.name === 'file') {
        if (request.headers.get('x-taskpath-user') !== userId)
          throw new InputError('File requests require the active account.', 401);
        const vaultId = store.config(userId)!.vaultId;
        if (route?.name === 'files' && request.method === 'GET')
          return json(files.manifest(userId, vaultId));
        if (fileUpload) {
          const { fileBytes, quotaBytes } = files.transferLimits(userId);
          const overhead = FILE_HEADER_MAX + 20;
          const bytes = await readBody(
            Math.min(fileBytes, quotaBytes) + overhead,
            userId,
            (size) =>
              size > fileBytes + overhead
                ? new InputError('File is too large.', 413)
                : new InputError(
                    'Waiting for space. Free storage or increase the file quota.',
                    507,
                  ),
          );

          let decoded;
          try {
            decoded = decodeFile(bytes, userId, vaultId);
          } catch {
            throw new InputError('Invalid encrypted file.');
          }
          files.upload(decoded.envelope, decoded.ciphertext);
          realtime?.notify(userId);
          return json({ ok: true });
        }
        const id = route.params.fileId || '';
        if (!validId(id)) throw new InputError('Invalid file ID.');
        if (request.method === 'GET')
          return new Response(files.content(userId, id), {
            headers: {
              ...headers,
              'Content-Type': 'application/octet-stream',
              'Content-Disposition': 'attachment',
            },
          });
        if (request.method === 'PATCH') {
          const data = await body(userId);
          let e;
          try {
            e = fileEnvelope(data, userId, vaultId);
          } catch {
            throw new InputError('Invalid encrypted file metadata.');
          }
          if (e.fileId !== id) throw new InputError('File ID mismatch.');
          files.rename(e);
          realtime?.notify(userId);
          return json({ ok: true });
        }
        if (request.method === 'DELETE') {
          files.delete(userId, id);
          realtime?.notify(userId);
          return json({ ok: true });
        }
      }
      if (route?.name === 'authLogout' && request.method === 'POST') {
        auth.logout(request, secure);
        realtime?.checkSessions();
        return json({ ok: true }, 200, { 'Set-Cookie': auth.cookie('', 0, secure) });
      }
      if (route?.name === 'authPassword' && request.method === 'POST') {
        const data = await body(userId);
        if (
          Object.keys(data).some(
            (k) => !['revision', 'config', 'currentCredential', 'credential'].includes(k),
          )
        )
          throw new InputError('Unsupported password-change payload.');
        if (
          typeof data.currentCredential !== 'string' ||
          typeof data.credential !== 'string' ||
          typeof data.revision !== 'number'
        )
          throw new InputError('Invalid password-change payload.');
        await auth.changePassword(
          client,
          request,
          data.currentCredential,
          data.credential,
          data.config,
          data.revision,
          secure,
        );
        realtime?.checkSessions();
        return json({ ok: true }, 200, { 'Set-Cookie': auth.cookie('', 0, secure) });
      }
      if (route?.name === 'events' && request.method === 'GET') {
        if (
          request.headers.get('origin') !== origin ||
          request.headers.get('sec-fetch-site') === 'cross-site'
        )
          throw new InputError('Cross-origin requests are not allowed.', 403);
        if (url.searchParams.get('userId') && url.searchParams.get('userId') !== userId)
          return json({ error: 'Account changed.' }, 401);
        if (!realtime || !server || request.headers.get('upgrade')?.toLowerCase() !== 'websocket')
          return json({ error: 'WebSocket upgrade required.' }, 426);
        if (
          server.upgrade(request, {
            data: { userId, authorized: () => auth.identity(request, secure) === userId },
          })
        )
          return;
        return json({ error: 'WebSocket upgrade failed.' }, 400);
      }
      if (route?.name === 'sync' && request.headers.get('x-taskpath-sync') !== '2')
        return json(
          {
            error:
              'Update Taskpath to sync. Close all tabs and PWA windows, then reopen. Local encrypted changes remain saved.',
          },
          426,
        );
      if (route?.name === 'sync' && request.method === 'GET')
        return json(store.syncBoard(userId, url.searchParams.get('cursor')));
      if (route?.name === 'sync' && request.method === 'POST') {
        const result = store.sync(userId, await body(userId));
        if (result.changed) realtime?.notify(userId);
        const { changed, ...response } = result;
        return json(response);
      }
      if (route?.name === 'reminders' && request.method === 'POST') {
        const data = await body(userId);
        if (Object.keys(data).some((k) => k !== 'tokens'))
          throw new InputError('Use opaque reminder tokens.');
        return json(store.claim(userId, data.tokens));
      }
      if (route?.name === 'push' && request.method === 'GET') return json(push.status(userId));
      if (route?.name === 'push' && request.method === 'POST') {
        const data = await body(userId);
        if (Object.keys(data).some((k) => k !== 'subscription'))
          throw new InputError('Use a browser push subscription.');
        return json(push.subscribe(userId, data.subscription));
      }
      if (route?.name === 'push' && request.method === 'DELETE') {
        const data = await body(userId);
        if (Object.keys(data).some((k) => k !== 'id'))
          throw new InputError('Use a subscription ID.');
        return json(push.remove(userId, data.id));
      }
      return json(
        {
          error:
            'Endpoint unavailable. Task operations and readable exports run in the unlocked browser.',
        },
        404,
      );
    } catch (error) {
      if (error instanceof InputError)
        return json(
          { error: error.message },
          error.status,
          error.status === 429 ? { 'Retry-After': '900' } : {},
        );
      // Never log request bodies, credentials, or encryption material.
      console.error('Taskpath request failed.');
      return json({ error: 'Could not complete the request. Please try again.' }, 500);
    }
  };
}
if (import.meta.main) {
  const quota = fileQuota(process.env.TASKPATH_FILE_QUOTA_MB);
  if (process.env.NODE_ENV === 'production') {
    releaseForDirectory(builtDirectory);
  }
  if (
    process.env.TASKPATH_PASSWORD ||
    process.env.TASKPATH_PASSWORD_HASH ||
    process.env.TASKPATH_USERNAME
  )
    throw new Error(
      'Remove legacy authentication environment variables. This version uses browser-based encrypted setup and a fresh database.',
    );
  const store = new Store(
    process.env.DATABASE_PATH || './data/taskpath-accounts.sqlite',
    undefined,
    process.env.TASKPATH_TIMEZONE,
  );
  const auth = new AuthManager(store.db, Number(process.env.TASKPATH_SESSION_DAYS || 30));
  const realtime = new Realtime();
  const push = new PushService(
    store,
    process.env.TASKPATH_PUSH_SUBJECT ||
      (process.env.TASKPATH_ORIGIN?.startsWith('https:') ? process.env.TASKPATH_ORIGIN : undefined),
  );
  const server = Bun.serve({
    hostname: process.env.HOST || '127.0.0.1',
    port: Number(process.env.PORT || 3000),
    maxRequestBodySize: FILE_TRANSFER_MAX + FILE_HEADER_MAX + 20,
    fetch: createHandler(
      store,
      auth,
      process.env.TASKPATH_ORIGIN,
      realtime,
      undefined,
      push,
      quota,
    ),
    websocket: realtime.websocket,
  });
  push.start();
  let telegram: TelegramAdmin | undefined;
  try {
    const config = telegramConfig(process.env);
    if (config) {
      telegram = new TelegramAdmin(store.db, auth, config, undefined, undefined, undefined, quota);
      telegram.start();
    }
  } catch {
    console.error(
      'Telegram admin disabled: configure a valid bot token, numeric admin ID, and public HTTPS TASKPATH_ORIGIN.',
    );
  }
  const launchURL = new URL('/', process.env.TASKPATH_ORIGIN || server.url);
  if (!process.env.TASKPATH_ORIGIN && ['0.0.0.0', '[::]'].includes(launchURL.hostname))
    launchURL.hostname = 'localhost';
  console.log(`Taskpath is ready at ${launchURL}`);
  console.log('Create an invitation with: bun run admin invite');
  const shutdown = async () => {
    realtime.close();
    await telegram?.stop();
    await push.stop();
    await server.stop();
    store.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
