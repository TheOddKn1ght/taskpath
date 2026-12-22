import { validId } from '../../public/crypto';
import {
  decodeFile,
  fileEnvelope,
  FILE_HEADER_MAX,
  FILE_TRANSFER_MAX,
} from '../../public/file-format';
import type { RouteMatch } from '../../public/router';
import { FileRepository } from '../db/files';
import type { Realtime } from '../realtime';
import { InputError, type Store } from '../store';
import { json, responseHeaders, type requestBody } from './common';

const frameOverhead = 4 + FILE_HEADER_MAX + 16;
export const maxUploadBytes = FILE_TRANSFER_MAX + frameOverhead;

export function createFileHandler(store: Store, quota: number, realtime?: Realtime) {
  const files = new FileRepository(store.orm, quota);

  return async (
    request: Request,
    route: RouteMatch<string>,
    userId: string,
    body: ReturnType<typeof requestBody>,
  ) => {
    if (request.headers.get('x-taskpath-user') !== userId)
      throw new InputError('File requests require the active account.', 401);
    const vaultId = store.config(userId)!.vaultId;
    if (route.name === 'files' && request.method === 'GET')
      return json(files.manifest(userId, vaultId));
    if (route.name === 'files' && request.method === 'PUT') {
      const { fileBytes, quotaBytes } = files.transferLimits(userId);
      const bytes = await body.bytes(
        userId,
        Math.min(fileBytes, quotaBytes) + frameOverhead,
        (size) =>
          size > fileBytes + frameOverhead
            ? new InputError('File is too large.', 413)
            : new InputError('Waiting for space. Free storage or increase the file quota.', 507),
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
          ...responseHeaders,
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment',
        },
      });
    if (request.method === 'PATCH') {
      const data = await body.json(userId);
      let envelope;
      try {
        envelope = fileEnvelope(data, userId, vaultId);
      } catch {
        throw new InputError('Invalid encrypted file metadata.');
      }
      if (envelope.fileId !== id) throw new InputError('File ID mismatch.');
      files.rename(envelope);
      realtime?.notify(userId);
      return json({ ok: true });
    }
    if (request.method === 'DELETE') {
      files.delete(userId, id);
      realtime?.notify(userId);
      return json({ ok: true });
    }
  };
}
