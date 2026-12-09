import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class FileUploadService {
  private readonly logger = new Logger(FileUploadService.name);
  private readonly supabase: SupabaseClient;

  constructor(private readonly configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');

    const supabaseSecretKey = this.configService.get<string>(
      'SUPABASE_SECRET_KEY',
    );

    if (!supabaseUrl || !supabaseSecretKey) {
      throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are required');
    }

    this.supabase = createClient(supabaseUrl, supabaseSecretKey);
  }

  async uploadFile(
    file: Express.Multer.File,
    bucket: string,
    folder?: string,
  ): Promise<string> {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const fileName = this.generateFileName(file);

    const filePath = folder ? `${folder}/${fileName}` : fileName;

    const { error } = await this.supabase.storage
      .from(bucket)
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: false,
      });

    if (error) {
      this.logger.error(`Supabase file upload error: ${error.message}`);

      throw new InternalServerErrorException('Failed to upload file');
    }

    const { data } = this.supabase.storage.from(bucket).getPublicUrl(filePath);

    return data.publicUrl;
  }

  async uploadFiles(
    files: Express.Multer.File[],
    bucket: string,
    folder?: string,
  ): Promise<string[]> {
    if (!files || files.length === 0) {
      throw new BadRequestException('At least one file is required');
    }

    return Promise.all(files.map((file) => this.uploadFile(file, bucket, folder)));
  }

  /**
   * Deletes a file using its public URL.
   * Best effort: never throws, so a storage hiccup does not fail the request.
   * URLs that do not belong to the given bucket are ignored.
   */
  async deleteFile(fileUrl: string, bucket: string): Promise<void> {
    const marker = `/object/public/${bucket}/`;
    const index = fileUrl.indexOf(marker);

    if (index === -1) {
      return;
    }

    const filePath = decodeURIComponent(
      fileUrl.substring(index + marker.length).split('?')[0],
    );

    const { error } = await this.supabase.storage
      .from(bucket)
      .remove([filePath]);

    if (error) {
      this.logger.warn(
        `Failed to delete file "${filePath}" from "${bucket}": ${error.message}`,
      );
    }
  }

  private generateFileName(file: Express.Multer.File): string {
    const extension = file.originalname.split('.').pop()?.toLowerCase() ?? 'bin';

    const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;

    return `${uniqueName}.${extension}`;
  }
}