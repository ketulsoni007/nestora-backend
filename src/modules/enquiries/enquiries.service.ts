import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { buildPaginatedResponse, PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EnquiryStatus, MessageKind, UserRole } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { chatGroupKey, NotificationsService } from '../notifications/notifications.service.js';
import { parseReferenceCode } from '../properties/properties.constants.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { userVisibleListing } from '../properties/saved-properties.service.js';
import type { CreateEnquiryDto } from './dto/create-enquiry.dto.js';
import type { MyEnquiriesQueryDto, ReceivedEnquiriesQueryDto } from './dto/enquiry-query.dto.js';
import type { EnquiryDto } from './dto/enquiry-response.dto.js';
import type { UpdateEnquiryDto } from './dto/update-enquiry.dto.js';
import { type Actor, isAdmin, sideOf, type ViewerSide } from './enquiry-access.js';
import { EnquiryMessagesService } from './enquiry-messages.service.js';
import { enquirySelectFor, toEnquiry } from './enquiry.mapper.js';
import { messageSelect } from './message.mapper.js';

/** How far ahead a visit can be asked for. */
const MAX_VISIT_DAYS_AHEAD = 90;
const OPEN_STATUSES = [EnquiryStatus.new, EnquiryStatus.in_progress];

/** Conversation lists: most recent activity first. */
const listOrder: Prisma.EnquiryOrderByWithRelationInput[] = [{ lastMessageAt: 'desc' }, { id: 'desc' }];

@Injectable()
export class EnquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly messages: EnquiryMessagesService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // User side

  /** Opens the conversation: the buyer's text is its first message. */
  async create(dto: CreateEnquiryDto, actor: Actor): Promise<EnquiryDto> {
    const property = await this.prisma.property.findFirst({
      where: { id: dto.propertyId, ...userVisibleListing },
      select: { id: true, agentId: true },
    });
    if (!property) {
      throw new NotFoundException(`Property with id "${dto.propertyId}" not found`);
    }

    // One open enquiry per listing: no spamming the agent. Ask again once it is closed.
    const open = await this.prisma.enquiry.findFirst({
      where: { propertyId: property.id, userId: actor.id, status: { in: OPEN_STATUSES } },
      select: { id: true },
    });
    if (open) {
      throw new ConflictException('You already have an open enquiry for this listing');
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { phone: true },
    });

    const now = new Date();
    const row = await this.prisma.enquiry.create({
      data: {
        propertyId: property.id,
        userId: actor.id,
        agentId: property.agentId,
        message: dto.message,
        contactPhone: dto.contactPhone ?? user.phone,
        preferredContactMethod: dto.preferredContactMethod ?? null,
        visitDate: dto.visitDate ? this.parseVisitDate(dto.visitDate) : null,
        phoneShared: dto.shareContact ?? true,
        lastMessageAt: now,
        buyerLastReadAt: now,
        createdAt: now,
        messages: {
          create: { senderId: actor.id, kind: MessageKind.text, body: dto.message, createdAt: now },
        },
      },
      select: enquirySelectFor('buyer'),
    });
    const enquiry = toEnquiry(row, 'buyer');
    this.realtime.enquiryCreated(enquiry, actor.id);
    await this.notifications.enquiryReceived({
      agentId: enquiry.agent.id,
      buyerId: actor.id,
      buyerName: enquiry.user.fullName,
      enquiryId: enquiry.id,
      propertyId: enquiry.property.id,
      propertyTitle: enquiry.property.title,
    });
    return enquiry;
  }

  /**
   * My conversations, latest activity first. Chats I cleared stay out until a
   * newer message arrives; asking about one listing (propertyId) ignores that,
   * so the listing page still knows an enquiry is open.
   */
  async findMine(
    query: MyEnquiriesQueryDto,
    actor: Actor,
  ): Promise<PaginatedResponseDto<EnquiryDto>> {
    const where: Prisma.EnquiryWhereInput = { userId: actor.id };
    if (query.status) where.status = query.status;
    if (query.propertyId) where.propertyId = query.propertyId;
    else Object.assign(where, this.notClearedBy('buyer'));
    return this.page(where, 'buyer', actor, query.page, query.limit);
  }

  /** The user takes back their own enquiry (it is closed, not deleted). */
  async withdraw(id: string, actor: Actor): Promise<EnquiryDto> {
    const row = await this.prisma.enquiry.findUnique({
      where: { id },
      select: { userId: true, agentId: true, status: true },
    });
    if (!row || row.userId !== actor.id) {
      throw new NotFoundException(`Enquiry with id "${id}" not found`);
    }
    if (row.status === EnquiryStatus.closed) {
      throw new BadRequestException('This enquiry is already closed');
    }

    const now = new Date();
    await this.prisma.enquiry.update({
      where: { id },
      data: { status: EnquiryStatus.closed, closedAt: now, lastMessageAt: now, buyerLastReadAt: now },
      select: { id: true },
    });
    await this.messages.addStatusLine({ id, ...row }, EnquiryStatus.closed, actor.id, now);
    const enquiry = await this.respond(id, 'buyer', actor);
    await this.notifications.enquiryWithdrawn({
      agentId: row.agentId,
      buyerId: actor.id,
      buyerName: enquiry.user.fullName,
      enquiryId: id,
      propertyTitle: enquiry.property.title,
    });
    return enquiry;
  }

  /** The buyer lets the agent see their phone and email (can't be taken back). */
  async shareContact(id: string, actor: Actor): Promise<EnquiryDto> {
    const row = await this.prisma.enquiry.findUnique({ where: { id }, select: { userId: true } });
    if (!row || row.userId !== actor.id) {
      throw new NotFoundException(`Enquiry with id "${id}" not found`);
    }
    await this.prisma.enquiry.update({ where: { id }, data: { phoneShared: true }, select: { id: true } });
    return this.respond(id, 'buyer', actor);
  }

  // ---------------------------------------------------------------------------
  // Agent / admin side

  /** Agents: enquiries sent to them. admin / superAdmin: all of them. */
  async findReceived(
    query: ReceivedEnquiriesQueryDto,
    actor: Actor,
  ): Promise<PaginatedResponseDto<EnquiryDto>> {
    const side: ViewerSide = isAdmin(actor) ? 'admin' : 'agent';
    const where: Prisma.EnquiryWhereInput =
      side === 'admin' ? {} : { agentId: actor.id, ...this.notClearedBy('agent') };
    if (query.status) where.status = query.status;
    if (query.propertyId) where.propertyId = query.propertyId;

    const search = query.search?.trim();
    if (search) {
      const contains = { contains: search, mode: 'insensitive' as const };
      const referenceNumber = parseReferenceCode(search);
      where.OR = [
        { user: { fullName: contains } },
        // Agents only find buyers by phone/email when the buyer shared them.
        ...(side === 'admin'
          ? [{ user: { email: contains } }, { user: { phone: contains } }]
          : [
              { phoneShared: true, user: { email: contains } },
              { phoneShared: true, user: { phone: contains } },
            ]),
        { property: { title: contains } },
        ...(referenceNumber !== null ? [{ property: { referenceNumber } }] : []),
      ];
    }

    return this.page(where, side, actor, query.page, query.limit);
  }

  /**
   * Status change and/or reply, by the listing's agent or a superAdmin. Both
   * show up in the conversation: the reply as a message, the status as a line.
   */
  async update(id: string, dto: UpdateEnquiryDto, actor: Actor): Promise<EnquiryDto> {
    if (dto.status === undefined && dto.reply === undefined) {
      throw new BadRequestException('Send a status, a reply, or both');
    }

    const row = await this.prisma.enquiry.findUnique({
      where: { id },
      select: { userId: true, agentId: true, status: true },
    });
    if (!row || !(actor.role === UserRole.superAdmin || row.agentId === actor.id)) {
      throw new NotFoundException(`Enquiry with id "${id}" not found`);
    }
    if (dto.reply && row.status === EnquiryStatus.closed && dto.status !== EnquiryStatus.in_progress) {
      throw new ForbiddenException('This enquiry is closed; reopen it to reply');
    }

    const now = new Date();
    const data: Prisma.EnquiryUpdateInput = {};
    if (row.agentId === actor.id) data.agentLastReadAt = now;

    if (dto.reply !== undefined) {
      data.reply = dto.reply;
      data.repliedAt = dto.reply ? now : null;
    }

    // Replying to a new enquiry means someone is working on it.
    let status = dto.status;
    if (status === undefined && dto.reply && row.status === EnquiryStatus.new) {
      status = EnquiryStatus.in_progress;
    }
    const statusChanged = status !== undefined && status !== row.status;
    if (statusChanged) {
      data.status = status;
      data.closedAt = status === EnquiryStatus.closed ? now : null;
    }
    // A silent move from new to in_progress (by replying) needs no line in the chat.
    const statusLine = statusChanged && dto.status !== undefined;
    if (dto.reply || statusLine) data.lastMessageAt = now;

    const thread = { id, userId: row.userId, agentId: row.agentId };
    const [, replyRow] = await this.prisma.$transaction([
      this.prisma.enquiry.update({ where: { id }, data, select: { id: true } }),
      ...(dto.reply
        ? [
            this.prisma.enquiryMessage.create({
              data: { enquiryId: id, senderId: actor.id, kind: MessageKind.text, body: dto.reply, createdAt: now },
              select: messageSelect,
            }),
          ]
        : []),
    ]);

    if (replyRow) await this.messages.deliver(thread, replyRow, actor.id);
    // The line goes after the reply, so "Closed" reads last.
    if (statusLine && status) {
      await this.messages.addStatusLine(thread, status, actor.id, new Date(now.getTime() + 1));
    }

    const side = sideOf(actor, row) ?? 'admin';
    const enquiry = await this.respond(id, side, actor, false);
    this.realtime.enquiryUpdated(enquiry, actor.id);
    if (statusLine && status) {
      await this.notifications.enquiryStatusChanged({
        buyerId: row.userId,
        actorId: actor.id,
        enquiryId: id,
        propertyTitle: enquiry.property.title,
        status,
        agentName: enquiry.agent.fullName,
      });
    }
    return enquiry;
  }

  // ---------------------------------------------------------------------------
  // Both

  /** Visible to the sender, the agent it was sent to, and admins. Others get 404. */
  async findOne(id: string, actor: Actor): Promise<EnquiryDto> {
    const owners = await this.prisma.enquiry.findUnique({
      where: { id },
      select: { userId: true, agentId: true },
    });
    const side = owners ? sideOf(actor, owners) : null;
    if (!side) throw new NotFoundException(`Enquiry with id "${id}" not found`);
    return this.respond(id, side, actor, false);
  }

  /**
   * "Delete chat" for one participant: their copy of the history is cleared
   * and the thread leaves their list until a newer message arrives.
   */
  async clear(id: string, actor: Actor): Promise<void> {
    const owners = await this.prisma.enquiry.findUnique({
      where: { id },
      select: { userId: true, agentId: true },
    });
    const side = owners ? sideOf(actor, owners) : null;
    if (!side) throw new NotFoundException(`Enquiry with id "${id}" not found`);
    if (side === 'admin') throw new ForbiddenException('Admins cannot clear conversations');

    const clearedAt = new Date();
    await this.prisma.enquiry.update({
      where: { id },
      data:
        side === 'buyer'
          ? { buyerClearedAt: clearedAt, buyerLastReadAt: clearedAt }
          : { agentClearedAt: clearedAt, agentLastReadAt: clearedAt },
      select: { id: true },
    });
    this.realtime.enquiryCleared(actor.id, { enquiryId: id, clearedAt: clearedAt.toISOString() });
    await this.notifications.markGroupRead(actor.id, chatGroupKey(id));
  }

  // ---------------------------------------------------------------------------

  /** Hidden for that side only while nothing newer than the clear has arrived. */
  private notClearedBy(side: 'buyer' | 'agent'): Prisma.EnquiryWhereInput {
    const field = side === 'buyer' ? 'buyerClearedAt' : 'agentClearedAt';
    return {
      AND: [
        {
          OR: [
            { [field]: null },
            { lastMessageAt: { gt: this.prisma.enquiry.fields[field] } },
          ],
        },
      ],
    };
  }

  private async respond(id: string, side: ViewerSide, actor: Actor, emit = true) {
    const row = await this.prisma.enquiry.findUniqueOrThrow({ where: { id }, select: enquirySelectFor(side) });
    const unread = side === 'admin' ? new Map<string, number>() : await this.messages.unreadCounts([id], actor.id);
    const enquiry = toEnquiry(row, side, unread.get(id) ?? 0);
    if (emit) this.realtime.enquiryUpdated(enquiry, actor.id);
    return enquiry;
  }

  private async page(
    where: Prisma.EnquiryWhereInput,
    side: ViewerSide,
    actor: Actor,
    page: number,
    limit: number,
  ) {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.enquiry.findMany({
        where,
        select: enquirySelectFor(side),
        orderBy: listOrder,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.enquiry.count({ where }),
    ]);
    const unread =
      side === 'admin'
        ? new Map<string, number>()
        : await this.messages.unreadCounts(rows.map((row) => row.id), actor.id);
    return buildPaginatedResponse(
      rows.map((row) => toEnquiry(row, side, unread.get(row.id) ?? 0)),
      total,
      page,
      limit,
    );
  }

  /** YYYY-MM-DD, a real date, from today (UTC) up to MAX_VISIT_DAYS_AHEAD. */
  private parseVisitDate(text: string): Date {
    const date = new Date(`${text}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
      throw new BadRequestException('visitDate is not a real date');
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const last = new Date(today);
    last.setUTCDate(last.getUTCDate() + MAX_VISIT_DAYS_AHEAD);

    if (date < today || date > last) {
      throw new BadRequestException(
        `visitDate must be between today and ${MAX_VISIT_DAYS_AHEAD} days from now`,
      );
    }
    return date;
  }
}
