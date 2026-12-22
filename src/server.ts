import type { Server } from 'bun';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { fileQuota } from '../public/file-format';
import { AuthManager } from './auth';
import { BUILD_MANIFEST, SOURCE_DIRECTORY, releaseForDirectory } from './client-release';
import { createAssetHandler } from './http/assets';
import { json, requestBody, requireSameOrigin } from './http/common';
import { createFileHandler, maxUploadBytes } from './http/files';
import { PushService } from './push';
import { Realtime, type RealtimeData } from './realtime';
import { serverRoutes } from './router';
import { InputError, Store } from './store';
import { TelegramAdmin, telegramConfig } from './telegram';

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
  const serveAsset = createAssetHandler(assetDirectory);
  const serveFile = createFileHandler(store, quota, realtime);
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

  return async (request: Request, server?: Pick<Server<RealtimeData>, 'upgrade' | 'requestIP'>) => {
    try {
      const url = new URL(request.url),
        path = url.pathname;
      const route = serverRoutes.match(path);
      const origin = trustedOrigin?.origin || url.origin;
      const secure = origin.startsWith('https:');
      const read = ['GET', 'HEAD'].includes(request.method);
      if (!read) {
        requireSameOrigin(request, origin);
        const fileUpload = route?.name === 'files' && request.method === 'PUT';
        const contentType = fileUpload ? 'application/octet-stream' : 'application/json';
        if (request.headers.get('content-type')?.split(';')[0] !== contentType)
          throw new InputError(`Use ${contentType}.`, 415);
      }
      const body = requestBody(request, auth, secure);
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
        const data = await body.json();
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
        const data = await body.json();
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
        const response = await serveAsset(request, path, origin);
        if (response) return response;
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
        const response = await serveFile(request, route, userId, body);
        if (response) return response;
      }
      if (route?.name === 'authLogout' && request.method === 'POST') {
        auth.logout(request, secure);
        realtime?.checkSessions();
        return json({ ok: true }, 200, { 'Set-Cookie': auth.cookie('', 0, secure) });
      }
      if (route?.name === 'authPassword' && request.method === 'POST') {
        const data = await body.json(userId);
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
        requireSameOrigin(request, origin);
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
        const result = store.sync(userId, await body.json(userId, 2 * 1024 * 1024));
        if (result.changed) realtime?.notify(userId);
        const { changed, ...response } = result;
        return json(response);
      }
      if (route?.name === 'reminders' && request.method === 'POST') {
        const data = await body.json(userId);
        if (Object.keys(data).some((k) => k !== 'tokens'))
          throw new InputError('Use opaque reminder tokens.');
        return json(store.claim(userId, data.tokens));
      }
      if (route?.name === 'push' && request.method === 'GET') return json(push.status(userId));
      if (route?.name === 'push' && request.method === 'POST') {
        const data = await body.json(userId);
        if (Object.keys(data).some((k) => k !== 'subscription'))
          throw new InputError('Use a browser push subscription.');
        return json(push.subscribe(userId, data.subscription));
      }
      if (route?.name === 'push' && request.method === 'DELETE') {
        const data = await body.json(userId);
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
    maxRequestBodySize: maxUploadBytes,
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
