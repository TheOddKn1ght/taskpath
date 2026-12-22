import { withFileKey } from './offline.js';
import {
  encryptFile,
  decryptFile,
  decryptFileMetadata,
  renameFile,
  imageType,
} from './file-crypto.js';
import { FILE_MAX, FILE_COUNT_MAX } from './file-format.js';
import {
  fileState,
  fileBlob,
  writeFiles,
  type FileState,
  type LocalFile,
} from './file-persistence.js';
import { filesChanged, syncFiles } from './file-sync.js';
export { fileState, syncFiles };
function fileEdited() {
  filesChanged();
  void syncFiles({ afterCurrent: true });
}
export async function listFiles() {
  return withFileKey(async (key, userId) => {
    const state = await fileState(userId),
      files = [];
    for (const entry of Object.values(state.files)) {
      try {
        files.push({ ...entry, details: await decryptFileMetadata(key, entry.envelope) });
      } catch {
        files.push({
          ...entry,
          details: { name: 'Unreadable file', type: '', lastModified: 0 },
          unreadable: true,
        });
      }
    }
    return { ...state, files };
  });
}
export async function addFile(file: File) {
  await withFileKey(async (key, userId, vaultId, epoch) => {
    const allowance = (await fileState(userId)).quota;
    const limit = allowance?.maxFileBytes ?? FILE_MAX;
    if (limit === 0 || file.size > limit)
      throw new Error(`Each file must be ${limit / 1_000_000} MB or smaller.`);
    const raw = new Uint8Array(await file.arrayBuffer());
    try {
      const encrypted = await encryptFile(key, userId, vaultId, raw, {
        name: file.name,
        type: file.type,
        lastModified: file.lastModified,
      });
      await writeFiles(userId, epoch, (s, b) => {
        const quota = s.quota?.quotaBytes ?? FILE_MAX;
        if (
          quota === 0 ||
          s.quota?.maxFileBytes === 0 ||
          file.size > (s.quota?.maxFileBytes ?? FILE_MAX) ||
          Object.values(s.files).reduce((sum, e) => sum + e.bytes, 0) + file.size > quota ||
          Object.keys(s.files).length >= FILE_COUNT_MAX
        )
          throw new Error('Not enough file storage. Free space before adding this file.');
        const id = encrypted.envelope.fileId;
        s.files[id] = {
          envelope: encrypted.envelope,
          uploadEnvelope: encrypted.envelope,
          bytes: file.size,
          cached: true,
          uploaded: false,
          pending: 'upload',
        };
        b.put(encrypted.ciphertext, [userId, id]);
      });
    } finally {
      raw.fill(0);
    }
  });
  fileEdited();
  void navigator.storage?.persist?.().catch(() => {});
}
function reviewedFile(state: FileState, id: string, changeId?: string) {
  const file = state.files[id];
  if (!file) throw new Error('This file has been deleted.');
  if (changeId !== undefined && file.envelope.metadata.changeId !== changeId)
    throw new Error('This file changed. Close this dialog and review the latest version.');
  return file;
}
export async function renameStoredFile(id: string, name: string, changeId?: string) {
  await withFileKey(async (key, userId, _vaultId, epoch) => {
    const old = reviewedFile(await fileState(userId), id, changeId);
    const envelope = await renameFile(key, old.envelope, name);
    await writeFiles(userId, epoch, (s) => {
      const current = reviewedFile(s, id, old.envelope.metadata.changeId);
      current.envelope = envelope;
      current.pending = current.uploaded ? 'rename' : 'upload';
      current.error = undefined;
    });
  });
  fileEdited();
}
export async function deleteStoredFile(id: string, changeId?: string) {
  await withFileKey(async (_key, userId, _vaultId, epoch) => {
    await writeFiles(userId, epoch, (s, b) => {
      reviewedFile(s, id, changeId);
      delete s.files[id];
      b.delete([userId, id]);
      if (!s.deletions.includes(id)) s.deletions.push(id);
    });
  });
  fileEdited();
}
export async function readStoredFile(id: string) {
  return withFileKey(async (key, userId) => {
    const entry = (await fileState(userId)).files[id];
    if (!entry) throw new Error('File was deleted.');
    const encrypted = await fileBlob(userId, id);
    if (!encrypted)
      throw new Error('This file has not finished downloading. Connect to download it.');
    const [bytes, details] = await Promise.all([
      decryptFile(key, entry.envelope, encrypted),
      decryptFileMetadata(key, entry.envelope),
    ]);
    return { bytes, details, imageType: imageType(bytes) };
  });
}
export function fileStatus(file: LocalFile) {
  return (
    file.error ||
    (file.pending === 'upload'
      ? 'Pending upload'
      : file.pending === 'rename'
        ? 'Pending rename'
        : file.cached
          ? 'Available offline'
          : 'Downloading')
  );
}
