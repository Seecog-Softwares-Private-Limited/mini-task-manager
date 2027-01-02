import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
  PayloadTooLargeException,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { createWriteStream } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Observable, finalize } from 'rxjs';
import type { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { resolveUploadsPath } from '../utils/upload-path.util';
import { generateUuid } from '../utils/uuid.util';

const MB = 1024 * 1024;

/** Largest task or subtask attachment. Keep in step with the web app and nginx. */
export const MAX_ATTACHMENT_BYTES = 500 * MB;

/** Files above this are not read into memory: no office preview, no copy between servers. */
export const MAX_IN_MEMORY_BYTES = 10 * MB;

/** Left free on the disk, which the database and other sites also use. */
const MIN_FREE_DISK_BYTES = 10 * 1024 * MB;

/** Leftovers from a restart mid-upload are deleted once this old. */
const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;

/** An uploaded file, saved on disk under a temporary name. */
export interface UploadedAttachmentFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

/** On the same disk as the stored files, so that keeping one is only a rename. */
function incomingDir(): string {
  return path.join(resolveUploadsPath(), '.incoming');
}

async function saveIncoming(req: Request, stream: Readable): Promise<{ path: string; size: number }> {
  await assertDiskSpace(Number(req.headers['content-length']) || 0);
  await fs.mkdir(incomingDir(), { recursive: true });
  const file = path.join(incomingDir(), generateUuid());
  const out = createWriteStream(file);
  try {
    await pipeline(stream, out);
  } catch (err) {
    // The connection dropped part way.
    await fs.rm(file, { force: true });
    throw err;
  }
  return { path: file, size: out.bytesWritten };
}

/** Multer storage that writes to disk as the bytes arrive. */
const incomingStorage = {
  _handleFile(
    req: Request,
    file: { stream: Readable },
    done: (err: unknown, info?: { path: string; size: number }) => void,
  ): void {
    saveIncoming(req, file.stream).then((info) => done(null, info), done);
  },
  _removeFile(_req: Request, file: { path: string }, done: (err: unknown) => void): void {
    fs.rm(file.path, { force: true }).then(() => done(null), done);
  },
};

/** Deletes the temporary file unless the handler moved it, whatever the outcome. */
@Injectable()
class RemoveIncomingFileInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const file = context.switchToHttp().getRequest<{ file?: UploadedAttachmentFile }>().file;
    return next.handle().pipe(
      finalize(() => {
        if (file?.path) void fs.rm(file.path, { force: true }).catch(() => undefined);
      }),
    );
  }
}

/** Accepts one attachment in the form field `file` and writes it straight to disk. */
export function AttachmentUpload() {
  return applyDecorators(
    UseInterceptors(
      FileInterceptor('file', {
        limits: { fileSize: MAX_ATTACHMENT_BYTES },
        storage: incomingStorage,
      }),
      RemoveIncomingFileInterceptor,
    ),
  );
}

export function assertAttachmentSize(bytes: number): void {
  if (bytes > MAX_ATTACHMENT_BYTES) {
    throw new PayloadTooLargeException(`File too large (max ${MAX_ATTACHMENT_BYTES / MB} MB)`);
  }
}

/** `incoming`: bytes still to be written. Not checked on a developer's own computer. */
export async function assertDiskSpace(incoming: number): Promise<void> {
  if (process.env.NODE_ENV !== 'production') return;
  const uploadsPath = resolveUploadsPath();
  await fs.mkdir(uploadsPath, { recursive: true });
  const disk = await fs.statfs(uploadsPath);
  if (disk.bavail * disk.bsize - incoming < MIN_FREE_DISK_BYTES) {
    throw new HttpException(
      'The server is low on storage. Please try again later.',
      507, // Insufficient Storage
    );
  }
}

/** Moves the temporary file to its final place. */
export async function keepUploadedFile(
  file: UploadedAttachmentFile,
  fullPath: string,
): Promise<void> {
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.rename(file.path, fullPath);
}

export async function removeStaleUploads(): Promise<void> {
  const dir = incomingDir();
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  for (const name of names) {
    const file = path.join(dir, name);
    const stat = await fs.stat(file).catch(() => null);
    if (stat && Date.now() - stat.mtimeMs > STALE_UPLOAD_MS) await fs.rm(file, { force: true });
  }
}
