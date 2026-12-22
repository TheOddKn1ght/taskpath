import { resolve } from 'node:path';
import { assetEncoding, compressAsset } from '../asset-encoding';
import { clientAsset } from '../client-assets';
import { SOURCE_DIRECTORY, sourceRelease, releaseForDirectory } from '../client-release';
import { responseHeaders } from './common';

const assets = new Map<string, [string, string]>();
for (const path of ['/', '/login', '/offline-shell', '/login-shell'])
  assets.set(path, ['index.html', 'text/html; charset=utf-8']);

for (const file of [
  'api-client.js',
  'api.js',
  'app.js',
  'auto-lock-settings.js',
  'auto-lock.js',
  'calendar-model.js',
  'crypto.js',
  'dates.js',
  'errors.js',
  'export-markdown.js',
  'file-client.js',
  'file-crypto.js',
  'file-format.js',
  'file-persistence.js',
  'file-sync.js',
  'markdown.js',
  'offline-model.js',
  'offline.js',
  'persistence.js',
  'picker-model.js',
  'realtime.js',
  'router.js',
  'search.js',
  'snooze.js',
  'stats.js',
  'sw.js',
  'tags.js',
  'task-history.js',
  'theme.js',
  'time-tracking.js',
  'vendor/marked.js',
])
  assets.set('/' + file, [file, 'text/javascript; charset=utf-8']);

for (const file of ['comic-neue-400.woff2', 'comic-neue-700.woff2'])
  assets.set('/' + file, [file, 'font/woff2']);
assets.set('/style.css', ['style.css', 'text/css; charset=utf-8']);

const themes = [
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
];
for (const [file, type] of [
  ['favicon.svg', 'image/svg+xml'],
  ['manifest.webmanifest', 'application/manifest+json'],
  ['icon-192.png', 'image/png'],
  ['icon-512.png', 'image/png'],
  ['apple-touch-icon.png', 'image/png'],
]) {
  assets.set('/' + file, [file, type]);
  for (const theme of themes) {
    const path = `themes/${theme}/${file}`;
    assets.set('/' + path, [path, type]);
  }
}

export function createAssetHandler(assetDirectory: string) {
  const fixedRelease =
    resolve(assetDirectory) === SOURCE_DIRECTORY ? null : releaseForDirectory(assetDirectory);
  const compressed = new Map<string, Uint8Array<ArrayBuffer>>();

  return async (request: Request, path: string, origin: string) => {
    const release = fixedRelease || sourceRelease();
    const prefix = `/assets/${release.version}`;
    const versioned = path.startsWith('/assets/');
    if (versioned && !path.startsWith(prefix + '/')) return;
    const asset = assets.get(versioned ? path.slice(prefix.length) : path);
    if (!asset) return;
    const [file, type] = asset;
    if (release.assets && !release.assets.has(file))
      return new Response(request.method === 'HEAD' ? null : 'Not found', {
        status: 404,
        headers: responseHeaders,
      });
    const socketOrigin = origin.replace(/^http/, 'ws');
    // Only public text assets are compressed/cached; authenticated APIs
    // and private file responses retain no-store and their existing body.
    const compressible =
      !!fixedRelease && versioned && /(?:javascript|css|svg|json|manifest)/.test(type);
    const encoding = compressible ? assetEncoding(request.headers.get('accept-encoding')) : null;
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
        ...responseHeaders,
        'Content-Type': type,
        ...(versioned ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {}),
        ...(compressible ? { Vary: 'Accept-Encoding' } : {}),
        ...(encoding ? { 'Content-Encoding': encoding } : {}),
        'Content-Security-Policy': responseHeaders['Content-Security-Policy'].replace(
          "connect-src 'self'",
          `connect-src 'self' ${socketOrigin}`,
        ),
      },
    });
  };
}
