import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import {
  AttachmentKind,
  EnquiryStatus,
  MessageKind,
  UserRole,
} from '../../../generated/prisma/enums.js';

export class MessageSenderDto {
  @ApiProperty() id: string;
  @ApiProperty() fullName: string;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
  @ApiProperty({ enum: UserRole }) role: UserRole;
}

export class MessageAttachmentDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: AttachmentKind }) kind: AttachmentKind;
  @ApiProperty() fileName: string;
  @ApiProperty() mimeType: string;
  @ApiProperty() sizeBytes: number;
  @ApiProperty({ nullable: true, type: Number }) width: number | null;
  @ApiProperty({ nullable: true, type: Number }) height: number | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Signed link, valid for about an hour. Null if it could not be made.',
  })
  url: string | null;
}

/** Only in admin responses: what the participants no longer see. */
export class MessageModerationDto {
  @ApiProperty({ nullable: true, type: String, description: 'Text as first sent, if edited' })
  originalBody: string | null;
  @ApiProperty({ nullable: true, type: String }) deletedById: string | null;
  @ApiProperty({ nullable: true, type: Date }) hiddenForBuyerAt: Date | null;
  @ApiProperty({ nullable: true, type: Date }) hiddenForAgentAt: Date | null;
}

export class MessageDto {
  @ApiProperty() id: string;
  @ApiProperty() enquiryId: string;
  @ApiProperty({ enum: MessageKind }) kind: MessageKind;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Null for deleted messages (participants) and attachment-only messages',
  })
  body: string | null;
  @ApiProperty({ enum: EnquiryStatus, nullable: true, description: 'status messages only' })
  statusChange: EnquiryStatus | null;
  @ApiProperty({ type: MessageSenderDto }) sender: MessageSenderDto;
  @ApiProperty({ type: [MessageAttachmentDto] }) attachments: MessageAttachmentDto[];
  @ApiProperty() createdAt: Date;
  @ApiProperty({ nullable: true, type: Date }) editedAt: Date | null;
  @ApiProperty() isDeleted: boolean;
  @ApiProperty({ nullable: true, type: Date }) deletedAt: Date | null;
  @ApiProperty({ description: 'The viewer can still edit it (own text, within 15 minutes)' })
  canEdit: boolean;
  @ApiProperty({ description: 'The viewer can still delete it for everyone (own, within 24 hours)' })
  canDeleteForEveryone: boolean;
  @ApiPropertyOptional({ type: MessageModerationDto, description: 'admin / superAdmin only' })
  moderation?: MessageModerationDto;
}

export class MessagePageDto {
  @ApiProperty({ type: [MessageDto], description: 'Newest first' }) data: MessageDto[];
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Pass as `before` to load older messages. Null when there are none.',
  })
  nextCursor: string | null;
}

/** Last message, for the conversation list. */
export class MessagePreviewDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: MessageKind }) kind: MessageKind;
  @ApiProperty({ nullable: true, type: String }) body: string | null;
  @ApiProperty({ enum: EnquiryStatus, nullable: true }) statusChange: EnquiryStatus | null;
  @ApiProperty() senderId: string;
  @ApiProperty() isDeleted: boolean;
  @ApiProperty() attachmentCount: number;
  @ApiProperty() createdAt: Date;
}

export class AttachmentUploadDto {
  @ApiProperty({ description: 'Send this back in the message' }) path: string;
  @ApiProperty({ description: 'For supabase-js uploadToSignedUrl' }) token: string;
  @ApiProperty({ description: 'PUT the file here with its Content-Type' }) signedUrl: string;
}

export class UnreadCountDto {
  @ApiProperty({ description: 'Unread messages across all my conversations' }) unread: number;
  @ApiProperty({ description: 'Conversations with at least one unread message' })
  conversations: number;
}
