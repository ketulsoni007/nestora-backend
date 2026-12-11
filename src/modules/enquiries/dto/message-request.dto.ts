import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { ToNullableString, ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
} from '../chat-attachments.service.js';

export const MESSAGE_MAX_LENGTH = 2000;

export class MessagesQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'nextCursor from the previous page' })
  @IsOptional()
  @IsUUID()
  before?: string;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 30;
}

export class RequestAttachmentUploadDto {
  @ApiProperty({ example: 'image/jpeg', enum: ALLOWED_ATTACHMENT_MIME_TYPES })
  @IsIn(ALLOWED_ATTACHMENT_MIME_TYPES)
  mimeType: string;

  @ApiProperty({ example: 524288, maximum: MAX_ATTACHMENT_BYTES })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ATTACHMENT_BYTES)
  sizeBytes: number;
}

export class AttachmentInputDto {
  @ApiProperty({ description: 'path returned by the upload endpoint' })
  @IsString()
  @MaxLength(500)
  path: string;

  @ApiProperty({ example: 'living-room.jpg' })
  @ToTrimmedString()
  @IsString()
  @Length(1, 255)
  fileName: string;

  @ApiProperty({ example: 'image/jpeg', enum: ALLOWED_ATTACHMENT_MIME_TYPES })
  @IsIn(ALLOWED_ATTACHMENT_MIME_TYPES)
  mimeType: string;

  @ApiProperty({ example: 524288 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_ATTACHMENT_BYTES)
  sizeBytes: number;

  @ApiPropertyOptional({ description: 'Images: pixel size, so the app can lay out before loading' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  width?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  height?: number;
}

export class SendMessageDto {
  @ApiPropertyOptional({ maxLength: MESSAGE_MAX_LENGTH, description: 'Optional when attachments are sent' })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MaxLength(MESSAGE_MAX_LENGTH)
  body?: string | null;

  @ApiPropertyOptional({ type: [AttachmentInputDto], maxItems: MAX_ATTACHMENTS_PER_MESSAGE })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ATTACHMENTS_PER_MESSAGE)
  @ValidateNested({ each: true })
  @Type(() => AttachmentInputDto)
  attachments?: AttachmentInputDto[];
}

export class EditMessageDto {
  @ApiProperty({ maxLength: MESSAGE_MAX_LENGTH })
  @ToTrimmedString()
  @IsString()
  @Length(1, MESSAGE_MAX_LENGTH)
  body: string;
}

export const DELETE_SCOPES = ['me', 'everyone'] as const;
export type DeleteScope = (typeof DELETE_SCOPES)[number];

export class DeleteMessageQueryDto {
  @ApiProperty({
    enum: DELETE_SCOPES,
    description: 'me: hide it for me only. everyone: sender only, within 24 hours.',
  })
  @IsIn(DELETE_SCOPES)
  scope: DeleteScope;
}
