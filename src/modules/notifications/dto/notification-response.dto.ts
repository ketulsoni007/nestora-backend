import { ApiProperty } from '@nestjs/swagger';

import { NotificationType } from '../../../generated/prisma/enums.js';

/** Values the app puts into the translated text, plus ids for the screen to open. */
export type NotificationParams = Record<string, string | number | null>;

export class NotificationActorDto {
  @ApiProperty() id: string;
  @ApiProperty() fullName: string;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
}

export class NotificationDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: NotificationType }) type: NotificationType;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    example: { enquiryId: 'uuid', propertyTitle: '3 BHK in Satellite', senderName: 'Amisha' },
    description: 'Depends on type; see NotificationsService for each one',
  })
  params: NotificationParams;
  @ApiProperty({ type: NotificationActorDto, nullable: true }) actor: NotificationActorDto | null;
  @ApiProperty({ description: 'How many events were merged into it (e.g. 3 new messages)' })
  count: number;
  @ApiProperty() isRead: boolean;
  @ApiProperty({ nullable: true, type: Date }) readAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ description: 'Last time it was created or bumped' }) updatedAt: Date;
}

export class NotificationUnreadDto {
  @ApiProperty() unread: number;
}
