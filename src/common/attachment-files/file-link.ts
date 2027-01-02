import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Response } from 'express';
import * as path from 'path';

/** Long enough to watch a video; every seek asks for the file again. */
const LINK_MS = 4 * 60 * 60 * 1000;

type FileLinkKind = 'attachment' | 'task-attachment';

interface FileLink {
  kind: FileLinkKind;
  id: string;
  organizationId: string;
  expires: number;
}

function sign(payload: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(`file-link:${payload}`).digest();
}

/**
 * A token that opens one file for a few hours. Lets the browser download or play it
 * itself, which it cannot do with an Authorization header.
 */
export function createFileLinkToken(
  kind: FileLinkKind,
  id: string,
  organizationId: string,
  secret: string,
): string {
  const link: FileLink = { kind, id, organizationId, expires: Date.now() + LINK_MS };
  const payload = Buffer.from(JSON.stringify(link)).toString('base64url');
  return `${payload}.${sign(payload, secret).toString('base64url')}`;
}

export function readFileLinkToken(token: string, kind: FileLinkKind, secret: string): FileLink {
  const [payload = '', signature = ''] = token.split('.');
  const given = Buffer.from(signature, 'base64url');
  const expected = sign(payload, secret);
  if (given.length === expected.length && timingSafeEqual(given, expected)) {
    const link = JSON.parse(Buffer.from(payload, 'base64url').toString()) as FileLink;
    if (link.kind === kind && link.expires > Date.now()) return link;
  }
  throw new ForbiddenException('This link has expired. Open the file again.');
}

const PLAYABLE = new Set(['.mp4', '.m4v', '.mov', '.webm', '.ogv', '.mp3', '.m4a', '.aac', '.wav', '.ogg']);

/**
 * Streams a file, with support for seeking. Only video and audio open in the page:
 * an uploaded HTML or SVG file must never run as part of this site.
 */
export function sendLinkedFile(
  res: Response,
  file: { path: string; fileName: string | null },
  download: boolean,
): Promise<void> {
  res.attachment(file.fileName ?? 'download');
  res.type(path.extname(file.path) || 'application/octet-stream');
  if (!download && PLAYABLE.has(path.extname(file.path).toLowerCase())) {
    res.setHeader('Content-Disposition', 'inline');
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  return new Promise((resolve, reject) => {
    res.sendFile(path.resolve(file.path), { cacheControl: false, dotfiles: 'allow' }, (err) => {
      // The browser closes the connection on every seek; that is not a failure.
      if (!err || res.headersSent) return resolve();
      res.removeHeader('Content-Disposition');
      reject(new NotFoundException('Attachment file not found'));
    });
  });
}
