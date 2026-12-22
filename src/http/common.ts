import type { AuthManager } from '../auth';
import { InputError, object } from '../store';

export const responseHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

export const json = (value: unknown, status = 200, extra: Record<string, string> = {}) =>
  Response.json(value, { status, headers: { ...responseHeaders, ...extra } });

export function requireSameOrigin(request: Request, origin: string) {
  if (
    request.headers.get('origin') !== origin ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    throw new InputError('Cross-origin requests are not allowed.', 403);
}

export function requestBody(request: Request, auth: AuthManager, secure: boolean) {
  async function bytes(
    userId: string | undefined,
    limit: number,
    tooLarge = (_size: number) => new InputError('Request is too large.', 413),
  ) {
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
  }

  async function json(userId?: string, limit = 32768) {
    const data = await bytes(userId, limit);
    try {
      return object(JSON.parse(data.toString()));
    } catch (error) {
      if (error instanceof InputError) throw error;
      throw new InputError('Invalid JSON.');
    }
  }

  return { bytes, json };
}
