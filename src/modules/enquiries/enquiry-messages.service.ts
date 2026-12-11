import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { EnquiryStatus, MessageKind } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { chatGroupKey, NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { attachmentKindOf, ChatAttachmentsService } from './chat-attachments.service.js';
import type {
  DeleteScope,
  EditMessageDto,
  MessagesQueryDto,
  RequestAttachmentUploadDto,
  SendMessageDto,
} from './dto/message-request.dto.js';
import type {
  AttachmentUploadDto,
  MessageDto,
  MessagePageDto,
  UnreadCountDto,
} from './dto/message-response.dto.js';
import { type Actor, sideOf, type ViewerSide } from './enquiry-access.js';
import { enquirySelectFor, toEnquiry } from './enquiry.mapper.js';
import {
  attachmentPaths,
  EDIT_WINDOW_MS,
  hiddenFilterFor,
  type MessageRow,
  messageSelect,
  toMessage,
  UNSEND_WINDOW_MS,
} from './message.mapper.js';

/** The parts of an enquiry the chat rules need. */
const threadSelect = {
  id: true,
  userId: true,
  agentId: true,
  status: true,
  buyerClearedAt: true,
  agentClearedAt: true,
} satisfies Prisma.EnquirySelect;

type Thread = Prisma.EnquiryGetPayload<{ select: typeof threadSelect }> & { side: ViewerSide };
type Participant = Thread & { side: 'buyer' | 'agent' };

/**
 * The conversation inside an enquiry. Sending goes through REST (validated and
 * saved here); Socket.IO only delivers the result to the buyer, the agent and
 * the admins. Nothing is hard-deleted.
 */
@Injectable()
export class EnquiryMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly storage: ChatAttachmentsService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Reading

  /** Newest first, `limit` at a time; pass nextCursor as `before` for older ones. */
  async list(enquiryId: string, query: MessagesQueryDto, actor: Actor): Promise<MessagePageDto> {
    const thread = await this.thread(enquiryId, actor);
    const clearedAt = clearedAtFor(thread);

    const where: Prisma.EnquiryMessageWhereInput = {
      enquiryId,
      ...hiddenFilterFor(thread.side),
      ...(clearedAt ? { createdAt: { gt: clearedAt } } : {}),
    };

    if (query.before) {
      const cursor = await this.prisma.enquiryMessage.findFirst({
        where: { id: query.before, enquiryId },
        select: { id: true, createdAt: true },
      });
      if (!cursor) throw new BadRequestException('Unknown cursor');
      where.AND = [
        {
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        },
      ];
    }

    const rows = await this.prisma.enquiryMessage.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: messageSelect,
    });
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;

    const urls = await this.storage.signedUrls(attachmentPaths(page, thread.side));
    const now = Date.now();
    return {
      data: page.map((row) => toMessage(row, { id: actor.id, side: thread.side }, urls, now)),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  /** Unread messages in each of these threads, for this participant. Missing ids mean 0. */
  async unreadCounts(enquiryIds: string[], viewerId: string): Promise<Map<string, number>> {
    if (enquiryIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<{ enquiryId: string; count: number }[]>`
      SELECT m.enquiry_id AS "enquiryId", COUNT(*)::int AS "count"
      FROM enquiry_messages m
      JOIN enquiries e ON e.id = m.enquiry_id
      WHERE m.enquiry_id IN (${Prisma.join(enquiryIds)})
        AND ${unreadCondition(viewerId)}
      GROUP BY m.enquiry_id`;
    return new Map(rows.map((row) => [row.enquiryId, row.count]));
  }

  /** Tab badge: unread messages across all of the viewer's conversations. */
  async unreadTotal(actor: Actor): Promise<UnreadCountDto> {
    const [row] = await this.prisma.$queryRaw<{ unread: number; conversations: number }[]>`
      SELECT COUNT(*)::int AS "unread", COUNT(DISTINCT m.enquiry_id)::int AS "conversations"
      FROM enquiry_messages m
      JOIN enquiries e ON e.id = m.enquiry_id
      WHERE (e.user_id = ${actor.id} OR e.agent_id = ${actor.id})
        AND ${unreadCondition(actor.id)}`;
    return { unread: row?.unread ?? 0, conversations: row?.conversations ?? 0 };
  }

  // ---------------------------------------------------------------------------
  // Writing (buyer and agent only; admins read)

  /** A one-time link the app uploads one file to, before sending the message. */
  async requestUpload(
    enquiryId: string,
    dto: RequestAttachmentUploadDto,
    actor: Actor,
  ): Promise<AttachmentUploadDto> {
    const thread = await this.openParticipantThread(enquiryId, actor);
    return this.storage.createUpload(thread.id, actor.id, dto.mimeType, dto.sizeBytes);
  }

  async send(enquiryId: string, dto: SendMessageDto, actor: Actor): Promise<MessageDto> {
    const thread = await this.openParticipantThread(enquiryId, actor);
    const body = dto.body ?? null;
    const attachments = dto.attachments ?? [];
    if (!body && attachments.length === 0) {
      throw new BadRequestException('Write a message or attach a file');
    }
    await this.checkUploads(thread, actor.id, attachments.map((a) => a.path));

    const now = new Date();
    const enquiryData: Prisma.EnquiryUpdateInput = {
      lastMessageAt: now,
      ...(thread.side === 'buyer' ? { buyerLastReadAt: now } : { agentLastReadAt: now }),
    };
    // The agent answering a new enquiry means someone is working on it.
    const startsWork = thread.side === 'agent' && thread.status === EnquiryStatus.new;
    if (startsWork) enquiryData.status = EnquiryStatus.in_progress;

    let row: MessageRow;
    try {
      [row] = await this.prisma.$transaction([
        this.prisma.enquiryMessage.create({
          data: {
            enquiryId,
            senderId: actor.id,
            kind: MessageKind.text,
            body,
            createdAt: now,
            attachments: {
              create: attachments.map((a, index) => ({
                kind: attachmentKindOf(a.mimeType),
                storagePath: a.path,
                fileName: a.fileName,
                mimeType: a.mimeType,
                sizeBytes: a.sizeBytes,
                width: a.width ?? null,
                height: a.height ?? null,
                sortOrder: index,
              })),
            },
          },
          select: messageSelect,
        }),
        this.prisma.enquiry.update({ where: { id: enquiryId }, data: enquiryData, select: { id: true } }),
      ]);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('An attachment was already sent');
      }
      throw error;
    }

    const message = await this.broadcast('message:new', thread, row, actor.id);
    if (startsWork) await this.announceEnquiry(enquiryId, actor.id);
    await this.notifyRecipient(thread, row);
    return message;
  }

  /** Fix the text of your own message, within 15 minutes. Admins still see the original. */
  async edit(
    enquiryId: string,
    messageId: string,
    dto: EditMessageDto,
    actor: Actor,
  ): Promise<MessageDto> {
    const thread = await this.participantThread(enquiryId, actor);
    const message = await this.ownMessage(thread, messageId, actor);
    if (Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw new ForbiddenException('Messages can only be edited for 15 minutes');
    }
    if (dto.body === message.body) return this.viewFor(thread, message, actor.id);

    const row = await this.prisma.enquiryMessage.update({
      where: { id: messageId },
      data: {
        body: dto.body,
        editedAt: new Date(),
        // Keep the first version only; later edits don't overwrite it.
        originalBody: message.originalBody ?? message.body,
      },
      select: messageSelect,
    });
    return this.broadcast('message:updated', thread, row, actor.id);
  }

  /**
   * everyone: the sender, within 24 hours; both sides see "This message was deleted".
   * me: either participant; it disappears for them only.
   */
  async remove(enquiryId: string, messageId: string, scope: DeleteScope, actor: Actor): Promise<void> {
    const thread = await this.participantThread(enquiryId, actor);

    if (scope === 'everyone') {
      const message = await this.ownMessage(thread, messageId, actor);
      if (Date.now() - message.createdAt.getTime() > UNSEND_WINDOW_MS) {
        throw new ForbiddenException('Messages can only be deleted for everyone within 24 hours');
      }
      const row = await this.prisma.enquiryMessage.update({
        where: { id: messageId },
        data: { deletedAt: new Date(), deletedById: actor.id },
        select: messageSelect,
      });
      await this.broadcast('message:updated', thread, row, actor.id);
      return;
    }

    const field = thread.side === 'buyer' ? 'hiddenForBuyerAt' : 'hiddenForAgentAt';
    const { count } = await this.prisma.enquiryMessage.updateMany({
      where: { id: messageId, enquiryId, [field]: null },
      data: { [field]: new Date() },
    });
    if (count === 0) {
      const exists = await this.prisma.enquiryMessage.count({ where: { id: messageId, enquiryId } });
      if (!exists) throw new NotFoundException(`Message with id "${messageId}" not found`);
      return; // already hidden
    }
    this.realtime.messageHidden(actor.id, { enquiryId, messageId });
  }

  /** The participant has read everything so far. Admins reading leave no trace. */
  async markRead(enquiryId: string, actor: Actor): Promise<void> {
    const thread = await this.thread(enquiryId, actor);
    if (thread.side === 'admin') return;

    const readAt = new Date();
    await this.prisma.enquiry.update({
      where: { id: enquiryId },
      data: thread.side === 'buyer' ? { buyerLastReadAt: readAt } : { agentLastReadAt: readAt },
      select: { id: true },
    });
    this.realtime.enquiryRead(thread, {
      enquiryId,
      side: thread.side,
      readerId: actor.id,
      readAt: readAt.toISOString(),
    });
    await this.notifications.markGroupRead(actor.id, chatGroupKey(enquiryId));
  }

  // ---------------------------------------------------------------------------
  // Used by EnquiriesService

  /** Adds the "status changed" line to the thread and delivers it. */
  async addStatusLine(
    thread: { id: string; userId: string; agentId: string },
    status: EnquiryStatus,
    actorId: string,
    at: Date,
  ) {
    const row = await this.prisma.enquiryMessage.create({
      data: { enquiryId: thread.id, senderId: actorId, kind: MessageKind.status, statusChange: status, createdAt: at },
      select: messageSelect,
    });
    await this.broadcast('message:new', thread, row, actorId);
  }

  /** Delivers a text message EnquiriesService saved (an agent reply sent the old way). */
  async deliver(thread: { userId: string; agentId: string }, row: MessageRow, actorId: string) {
    await this.broadcast('message:new', thread, row, actorId);
    await this.notifyRecipient(thread, row);
  }

  // ---------------------------------------------------------------------------

  private async thread(enquiryId: string, actor: Actor): Promise<Thread> {
    const row = await this.prisma.enquiry.findUnique({ where: { id: enquiryId }, select: threadSelect });
    const side = row ? sideOf(actor, row) : null;
    if (!row || !side) throw new NotFoundException(`Enquiry with id "${enquiryId}" not found`);
    return { ...row, side };
  }

  private async participantThread(enquiryId: string, actor: Actor): Promise<Participant> {
    const thread = await this.thread(enquiryId, actor);
    if (thread.side === 'admin') {
      throw new ForbiddenException('Admins can read conversations but not write in them');
    }
    return thread as Participant;
  }

  private async openParticipantThread(enquiryId: string, actor: Actor): Promise<Participant> {
    const thread = await this.participantThread(enquiryId, actor);
    if (thread.status === EnquiryStatus.closed) {
      throw new ForbiddenException('This enquiry is closed');
    }
    return thread;
  }

  private async ownMessage(thread: Thread, messageId: string, actor: Actor) {
    const message = await this.prisma.enquiryMessage.findFirst({
      where: { id: messageId, enquiryId: thread.id },
      select: messageSelect,
    });
    if (!message) throw new NotFoundException(`Message with id "${messageId}" not found`);
    if (message.senderId !== actor.id || message.kind !== MessageKind.text) {
      throw new ForbiddenException('You can only change your own messages');
    }
    if (message.deletedAt) throw new BadRequestException('This message was deleted');
    return message;
  }

  /** Each file must be this sender's upload for this thread, and really in storage. */
  private async checkUploads(thread: Thread, senderId: string, paths: string[]) {
    const folder = this.storage.folderFor(thread.id, senderId);
    if (paths.some((path) => !path.startsWith(folder) || path.includes('..'))) {
      throw new BadRequestException('Attachment does not belong to this conversation');
    }
    if (new Set(paths).size !== paths.length) {
      throw new BadRequestException('The same file was attached twice');
    }
    const found = await Promise.all(paths.map((path) => this.storage.exists(path)));
    if (found.includes(false)) {
      throw new BadRequestException('An attachment did not finish uploading; try again');
    }
  }

  private async viewFor(thread: Thread, row: MessageRow, viewerId: string): Promise<MessageDto> {
    const urls = await this.storage.signedUrls(attachmentPaths([row], thread.side));
    return toMessage(row, { id: viewerId, side: thread.side }, urls);
  }

  /** Pushes each side's view of the message; returns the actor's view for the HTTP response. */
  private async broadcast(
    type: 'message:new' | 'message:updated',
    thread: { userId: string; agentId: string },
    row: MessageRow,
    actorId: string,
  ): Promise<MessageDto> {
    // Admins see deleted content, so their set of paths is the widest.
    const urls = await this.storage.signedUrls(attachmentPaths([row], 'admin'));
    const now = Date.now();
    const views = {
      buyer: toMessage(row, { id: thread.userId, side: 'buyer' }, urls, now),
      agent: toMessage(row, { id: thread.agentId, side: 'agent' }, urls, now),
      admin: toMessage(row, { id: actorId, side: 'admin' }, urls, now),
    };
    this.realtime.message(type, thread, views, actorId);

    if (actorId === thread.userId) return views.buyer;
    if (actorId === thread.agentId) return views.agent;
    return views.admin;
  }

  /** The other participant gets a (merged) "new message" notification, unless the chat is open. */
  private async notifyRecipient(thread: { userId: string; agentId: string }, row: MessageRow) {
    const recipientId = row.senderId === thread.userId ? thread.agentId : thread.userId;
    if (recipientId === row.senderId) return;
    const enquiry = await this.prisma.enquiry.findUnique({
      where: { id: row.enquiryId },
      select: { property: { select: { title: true } } },
    });
    await this.notifications.messageReceived({
      recipientId,
      senderId: row.senderId,
      senderName: row.sender.fullName,
      enquiryId: row.enquiryId,
      propertyTitle: enquiry?.property.title ?? '',
      body: row.body,
      attachmentCount: row.attachments.length,
    });
  }

  /** Status moved as a side effect of a message: refresh lists everywhere. */
  private async announceEnquiry(enquiryId: string, actorId: string) {
    const row = await this.prisma.enquiry.findUniqueOrThrow({
      where: { id: enquiryId },
      select: enquirySelectFor('admin'),
    });
    this.realtime.enquiryUpdated(toEnquiry(row, 'admin'), actorId);
  }
}

function clearedAtFor(thread: Thread): Date | null {
  if (thread.side === 'buyer') return thread.buyerClearedAt;
  if (thread.side === 'agent') return thread.agentClearedAt;
  return null;
}

/**
 * Messages from the other participant, not deleted, not hidden by the viewer,
 * and newer than both what they last read and when they cleared the chat.
 * Status lines don't count.
 */
function unreadCondition(viewerId: string) {
  return Prisma.sql`m.sender_id <> ${viewerId}
    AND m.deleted_at IS NULL
    AND m.kind = 'text'
    AND (
      (e.user_id = ${viewerId}
        AND m.hidden_for_buyer_at IS NULL
        AND m.created_at > COALESCE(GREATEST(e.buyer_last_read_at, e.buyer_cleared_at), 'epoch'::timestamp))
      OR
      (e.agent_id = ${viewerId}
        AND m.hidden_for_agent_at IS NULL
        AND m.created_at > COALESCE(GREATEST(e.agent_last_read_at, e.agent_cleared_at), 'epoch'::timestamp))
    )`;
}
