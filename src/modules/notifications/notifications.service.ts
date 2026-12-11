import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import { buildPaginatedResponse, type PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  EnquiryStatus,
  NotificationType,
  UserRole,
  UserStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import type { NotificationQueryDto } from './dto/notification-query.dto.js';
import type { NotificationDto, NotificationParams } from './dto/notification-response.dto.js';

const notificationSelect = {
  id: true,
  type: true,
  params: true,
  count: true,
  readAt: true,
  createdAt: true,
  updatedAt: true,
  actor: { select: { id: true, fullName: true, avatarUrl: true } },
} satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

interface NotifyInput {
  userId: string;
  type: NotificationType;
  params: NotificationParams;
  actorId?: string | null;
  /** Merge into the unread notification with this key instead of adding a row. */
  groupKey?: string;
}

/** Longest message preview kept in a notification. */
const PREVIEW_LENGTH = 120;

export const chatGroupKey = (enquiryId: string) => `chat:${enquiryId}`;

function toNotification(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    type: row.type,
    params: (row.params ?? {}) as NotificationParams,
    actor: row.actor,
    count: row.count,
    isRead: !!row.readAt,
    readAt: row.readAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * In-app notifications: saved (so they survive the app being closed) and
 * pushed over the socket when the person is online. Creating one never fails
 * the request that caused it.
 *
 * Params per type (the app builds the text and the link from them):
 * - enquiry_received: enquiryId, propertyId, propertyTitle, buyerName
 * - message_received: enquiryId, propertyTitle, senderName, preview, attachmentCount
 * - enquiry_status_changed: enquiryId, propertyTitle, status, agentName
 * - enquiry_withdrawn: enquiryId, propertyTitle, buyerName
 * - listing_approved: propertyId, propertyTitle
 * - listing_rejected: propertyId, propertyTitle, reason
 * - listing_submitted: propertyId, propertyTitle, agentName
 * - account_restored: (none)
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  // ---------------------------------------------------------------------------
  // The bell (the signed-in user's own notifications)

  async list(userId: string, query: NotificationQueryDto): Promise<PaginatedResponseDto<NotificationDto>> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      deletedAt: null,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        select: notificationSelect,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return buildPaginatedResponse(rows.map(toNotification), total, query.page, query.limit);
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, readAt: null, deletedAt: null } });
  }

  async markRead(id: string, userId: string): Promise<NotificationDto> {
    const row = await this.prisma.notification.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, readAt: true },
    });
    if (!row) throw new NotFoundException(`Notification with id "${id}" not found`);

    const updated = await this.prisma.notification.update({
      where: { id },
      data: { readAt: row.readAt ?? new Date() },
      select: notificationSelect,
    });
    if (!row.readAt) await this.announceRead(userId, [id], false);
    return toNotification(updated);
  }

  async markAllRead(userId: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null, deletedAt: null },
      data: { readAt: new Date() },
    });
    if (count > 0) await this.announceRead(userId, [], true);
  }

  async remove(id: string, userId: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date(), readAt: new Date() },
    });
    if (count === 0) throw new NotFoundException(`Notification with id "${id}" not found`);
    await this.announceRead(userId, [id], false);
  }

  /** Opening a conversation reads its message notification too. */
  async markGroupRead(userId: string, groupKey: string): Promise<void> {
    await this.safely(async () => {
      const rows = await this.prisma.notification.findMany({
        where: { userId, groupKey, readAt: null, deletedAt: null },
        select: { id: true },
      });
      if (rows.length === 0) return;
      const ids = rows.map((row) => row.id);
      await this.prisma.notification.updateMany({ where: { id: { in: ids } }, data: { readAt: new Date() } });
      await this.announceRead(userId, ids, false);
    });
  }

  // ---------------------------------------------------------------------------
  // Events (called by the other modules)

  enquiryReceived(e: {
    agentId: string;
    buyerId: string;
    buyerName: string;
    enquiryId: string;
    propertyId: string;
    propertyTitle: string;
  }) {
    return this.notify({
      userId: e.agentId,
      type: NotificationType.enquiry_received,
      actorId: e.buyerId,
      params: {
        enquiryId: e.enquiryId,
        propertyId: e.propertyId,
        propertyTitle: e.propertyTitle,
        buyerName: e.buyerName,
      },
    });
  }

  /** Skipped while the recipient has that conversation open. Merged per conversation. */
  async messageReceived(e: {
    recipientId: string;
    senderId: string;
    senderName: string;
    enquiryId: string;
    propertyTitle: string;
    body: string | null;
    attachmentCount: number;
  }) {
    if (await this.realtime.isViewingChat(e.recipientId, e.enquiryId)) return;

    const preview =
      e.body && e.body.length > PREVIEW_LENGTH ? `${e.body.slice(0, PREVIEW_LENGTH - 1)}…` : e.body;
    return this.notify({
      userId: e.recipientId,
      type: NotificationType.message_received,
      actorId: e.senderId,
      groupKey: chatGroupKey(e.enquiryId),
      params: {
        enquiryId: e.enquiryId,
        propertyTitle: e.propertyTitle,
        senderName: e.senderName,
        preview,
        attachmentCount: e.attachmentCount,
      },
    });
  }

  enquiryStatusChanged(e: {
    buyerId: string;
    actorId: string;
    enquiryId: string;
    propertyTitle: string;
    status: EnquiryStatus;
    agentName: string;
  }) {
    if (e.status === EnquiryStatus.new) return Promise.resolve();
    return this.notify({
      userId: e.buyerId,
      type: NotificationType.enquiry_status_changed,
      actorId: e.actorId,
      params: {
        enquiryId: e.enquiryId,
        propertyTitle: e.propertyTitle,
        status: e.status,
        agentName: e.agentName,
      },
    });
  }

  enquiryWithdrawn(e: {
    agentId: string;
    buyerId: string;
    buyerName: string;
    enquiryId: string;
    propertyTitle: string;
  }) {
    return this.notify({
      userId: e.agentId,
      type: NotificationType.enquiry_withdrawn,
      actorId: e.buyerId,
      params: { enquiryId: e.enquiryId, propertyTitle: e.propertyTitle, buyerName: e.buyerName },
    });
  }

  /** To the listing's agent, unless they reviewed it themselves. */
  listingReviewed(e: {
    agentId: string;
    actorId: string;
    propertyId: string;
    propertyTitle: string;
    approved: boolean;
    reason?: string | null;
  }) {
    if (e.agentId === e.actorId) return Promise.resolve();
    return this.notify({
      userId: e.agentId,
      type: e.approved ? NotificationType.listing_approved : NotificationType.listing_rejected,
      actorId: e.actorId,
      params: {
        propertyId: e.propertyId,
        propertyTitle: e.propertyTitle,
        ...(e.approved ? {} : { reason: e.reason ?? null }),
      },
    });
  }

  /** To every active admin and superAdmin. */
  async listingSubmitted(e: { agentId: string; propertyId: string; propertyTitle: string }) {
    await this.safely(async () => {
      const [agent, admins] = await Promise.all([
        this.prisma.user.findUnique({ where: { id: e.agentId }, select: { fullName: true } }),
        this.prisma.user.findMany({
          where: {
            role: { in: [UserRole.admin, UserRole.superAdmin] },
            status: UserStatus.active,
            deletedAt: null,
            id: { not: e.agentId },
          },
          select: { id: true },
        }),
      ]);
      await Promise.all(
        admins.map((admin) =>
          this.notify({
            userId: admin.id,
            type: NotificationType.listing_submitted,
            actorId: e.agentId,
            params: {
              propertyId: e.propertyId,
              propertyTitle: e.propertyTitle,
              agentName: agent?.fullName ?? '',
            },
          }),
        ),
      );
    });
  }

  accountRestored(userId: string, actorId: string) {
    return this.notify({ userId, type: NotificationType.account_restored, actorId, params: {} });
  }

  // ---------------------------------------------------------------------------

  private async notify(input: NotifyInput): Promise<void> {
    await this.safely(async () => {
      let row: NotificationRow | null = null;

      if (input.groupKey) {
        const open = await this.prisma.notification.findFirst({
          where: { userId: input.userId, groupKey: input.groupKey, readAt: null, deletedAt: null },
          select: { id: true },
          orderBy: { updatedAt: 'desc' },
        });
        if (open) {
          row = await this.prisma.notification.update({
            where: { id: open.id },
            data: {
              count: { increment: 1 },
              params: input.params,
              actorId: input.actorId ?? null,
            },
            select: notificationSelect,
          });
        }
      }

      row ??= await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          params: input.params,
          actorId: input.actorId ?? null,
          groupKey: input.groupKey ?? null,
        },
        select: notificationSelect,
      });

      const unread = await this.unreadCount(input.userId);
      this.realtime.notificationCreated(input.userId, { notification: toNotification(row), unread });
    });
  }

  private async announceRead(userId: string, ids: string[], all: boolean) {
    const unread = await this.unreadCount(userId);
    this.realtime.notificationsRead(userId, { ids, all, unread });
  }

  private async safely(work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      this.logger.warn(`Notification failed: ${(error as Error).message}`);
    }
  }
}
