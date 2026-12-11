import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';

import { AttachmentKind } from '../../generated/prisma/enums.js';

/** Private bucket: files are only reachable through short-lived signed links. */
export const CHAT_BUCKET = 'chat-attachments';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
/** How long a signed download link works. The app reloads the thread after that. */
export const SIGNED_URL_TTL_SECONDS = 60 * 60;

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};
export const ALLOWED_ATTACHMENT_MIME_TYPES = Object.keys(EXTENSION_BY_MIME);

export const attachmentKindOf = (mimeType: string): AttachmentKind =>
  mimeType.startsWith('image/') ? AttachmentKind.image : AttachmentKind.document;

export interface SignedUpload {
  path: string;
  token: string;
  signedUrl: string;
}

/**
 * Chat files in Supabase Storage. The app uploads straight to Supabase with a
 * one-time signed upload link (the file never passes through this server),
 * then sends the message with the file's path. Paths are
 * `<enquiryId>/<uploaderId>/<uuid>.<ext>`, so a path can be checked against
 * the thread and the sender.
 */
@Injectable()
export class ChatAttachmentsService implements OnModuleInit {
  private readonly logger = new Logger(ChatAttachmentsService.name);
  private readonly supabase: SupabaseClient;

  constructor(config: ConfigService) {
    this.supabase = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SECRET_KEY'),
    );
  }

  /** Creates the private bucket the first time (size and type limits are enforced by Supabase too). */
  async onModuleInit() {
    try {
      const { data } = await this.supabase.storage.getBucket(CHAT_BUCKET);
      if (data) return;

      const { error } = await this.supabase.storage.createBucket(CHAT_BUCKET, {
        public: false,
        fileSizeLimit: MAX_ATTACHMENT_BYTES,
        allowedMimeTypes: ALLOWED_ATTACHMENT_MIME_TYPES,
      });
      if (error) throw error;
      this.logger.log(`Created private storage bucket "${CHAT_BUCKET}"`);
    } catch (error) {
      // Don't stop the server: chat still works without attachments.
      this.logger.warn(
        `Could not check or create bucket "${CHAT_BUCKET}": ${(error as Error).message}`,
      );
    }
  }

  /** Folder one person's uploads for one thread go in. */
  folderFor(enquiryId: string, uploaderId: string) {
    return `${enquiryId}/${uploaderId}/`;
  }

  async createUpload(
    enquiryId: string,
    uploaderId: string,
    mimeType: string,
    sizeBytes: number,
  ): Promise<SignedUpload> {
    const extension = EXTENSION_BY_MIME[mimeType];
    if (!extension) {
      throw new BadRequestException(
        `Only ${ALLOWED_ATTACHMENT_MIME_TYPES.join(', ')} files can be sent`,
      );
    }
    if (sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException('Files can be at most 10 MB');
    }

    const path = `${this.folderFor(enquiryId, uploaderId)}${randomUUID()}.${extension}`;
    const { data, error } = await this.supabase.storage
      .from(CHAT_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !data) {
      this.logger.error(`Signed upload link failed: ${error?.message}`);
      throw new InternalServerErrorException('Could not prepare the upload');
    }
    return { path: data.path, token: data.token, signedUrl: data.signedUrl };
  }

  async exists(path: string): Promise<boolean> {
    const { data, error } = await this.supabase.storage.from(CHAT_BUCKET).exists(path);
    return !error && data;
  }

  /** path → signed download link. Paths that fail are left out (the app shows a placeholder). */
  async signedUrls(paths: string[]): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    if (paths.length === 0) return urls;

    const { data, error } = await this.supabase.storage
      .from(CHAT_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    if (error || !data) {
      this.logger.warn(`Signed download links failed: ${error?.message}`);
      return urls;
    }
    for (const item of data) {
      if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    }
    return urls;
  }
}
