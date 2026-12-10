import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { buildPaginatedResponse, PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { EnquiryStatus, UserRole } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { parseReferenceCode } from '../properties/properties.constants.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { userVisibleListing } from '../properties/saved-properties.service.js';
import type { CreateEnquiryDto } from './dto/create-enquiry.dto.js';
import type { MyEnquiriesQueryDto, ReceivedEnquiriesQueryDto } from './dto/enquiry-query.dto.js';
import type { EnquiryDto } from './dto/enquiry-response.dto.js';
import type { UpdateEnquiryDto } from './dto/update-enquiry.dto.js';
import { enquirySelect, toEnquiry } from './enquiry.mapper.js';

type Actor = Pick<AuthenticatedUser, 'id' | 'role'>;

/** How far ahead a visit can be asked for. */
const MAX_VISIT_DAYS_AHEAD = 90;
const OPEN_STATUSES = [EnquiryStatus.new, EnquiryStatus.in_progress];

const canViewAll = (actor: Actor) =>
  actor.role === UserRole.admin || actor.role === UserRole.superAdmin;

@Injectable()
export class EnquiriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  // ---------------------------------------------------------------------------
  // User side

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

    const row = await this.prisma.enquiry.create({
      data: {
        propertyId: property.id,
        userId: actor.id,
        agentId: property.agentId,
        message: dto.message,
        contactPhone: dto.contactPhone ?? user.phone,
        preferredContactMethod: dto.preferredContactMethod ?? null,
        visitDate: dto.visitDate ? this.parseVisitDate(dto.visitDate) : null,
      },
      select: enquirySelect,
    });
    const enquiry = toEnquiry(row);
    this.realtime.enquiryCreated(enquiry, actor.id);
    return enquiry;
  }

  async findMine(
    query: MyEnquiriesQueryDto,
    actor: Actor,
  ): Promise<PaginatedResponseDto<EnquiryDto>> {
    const where: Prisma.EnquiryWhereInput = { userId: actor.id };
    if (query.status) where.status = query.status;
    if (query.propertyId) where.propertyId = query.propertyId;
    return this.page(where, query.page, query.limit);
  }

  /** The user takes back their own enquiry (it is closed, not deleted). */
  async withdraw(id: string, actor: Actor): Promise<EnquiryDto> {
    const row = await this.prisma.enquiry.findUnique({
      where: { id },
      select: { userId: true, status: true },
    });
    if (!row || row.userId !== actor.id) {
      throw new NotFoundException(`Enquiry with id "${id}" not found`);
    }
    if (row.status === EnquiryStatus.closed) {
      throw new BadRequestException('This enquiry is already closed');
    }

    const updated = await this.prisma.enquiry.update({
      where: { id },
      data: { status: EnquiryStatus.closed, closedAt: new Date() },
      select: enquirySelect,
    });
    const enquiry = toEnquiry(updated);
    this.realtime.enquiryUpdated(enquiry, actor.id);
    return enquiry;
  }

  // ---------------------------------------------------------------------------
  // Agent / admin side

  /** Agents: enquiries sent to them. admin / superAdmin: all of them. */
  async findReceived(
    query: ReceivedEnquiriesQueryDto,
    actor: Actor,
  ): Promise<PaginatedResponseDto<EnquiryDto>> {
    const where: Prisma.EnquiryWhereInput = canViewAll(actor) ? {} : { agentId: actor.id };
    if (query.status) where.status = query.status;
    if (query.propertyId) where.propertyId = query.propertyId;

    const search = query.search?.trim();
    if (search) {
      const contains = { contains: search, mode: 'insensitive' as const };
      const referenceNumber = parseReferenceCode(search);
      where.OR = [
        { user: { fullName: contains } },
        { user: { email: contains } },
        { user: { phone: contains } },
        { property: { title: contains } },
        ...(referenceNumber !== null ? [{ property: { referenceNumber } }] : []),
      ];
    }

    return this.page(where, query.page, query.limit);
  }

  /** Status change and/or reply, by the listing's agent or a superAdmin. */
  async update(id: string, dto: UpdateEnquiryDto, actor: Actor): Promise<EnquiryDto> {
    if (dto.status === undefined && dto.reply === undefined) {
      throw new BadRequestException('Send a status, a reply, or both');
    }

    const row = await this.prisma.enquiry.findUnique({
      where: { id },
      select: { agentId: true, status: true },
    });
    if (!row || !(actor.role === UserRole.superAdmin || row.agentId === actor.id)) {
      throw new NotFoundException(`Enquiry with id "${id}" not found`);
    }

    const now = new Date();
    const data: Prisma.EnquiryUpdateInput = {};

    if (dto.reply !== undefined) {
      data.reply = dto.reply;
      data.repliedAt = dto.reply ? now : null;
    }

    // Replying to a new enquiry means someone is working on it.
    let status = dto.status;
    if (status === undefined && dto.reply && row.status === EnquiryStatus.new) {
      status = EnquiryStatus.in_progress;
    }
    if (status !== undefined && status !== row.status) {
      data.status = status;
      data.closedAt = status === EnquiryStatus.closed ? now : null;
    }

    const updated = await this.prisma.enquiry.update({ where: { id }, data, select: enquirySelect });
    const enquiry = toEnquiry(updated);
    this.realtime.enquiryUpdated(enquiry, actor.id);
    return enquiry;
  }

  // ---------------------------------------------------------------------------
  // Both

  /** Visible to the sender, the agent it was sent to, and admins. Others get 404. */
  async findOne(id: string, actor: Actor): Promise<EnquiryDto> {
    const row = await this.prisma.enquiry.findUnique({ where: { id }, select: enquirySelect });
    const canSee =
      row && (canViewAll(actor) || row.user.id === actor.id || row.agent.id === actor.id);
    if (!row || !canSee) {
      throw new NotFoundException(`Enquiry with id "${id}" not found`);
    }
    return toEnquiry(row);
  }

  // ---------------------------------------------------------------------------

  private async page(where: Prisma.EnquiryWhereInput, page: number, limit: number) {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.enquiry.findMany({
        where,
        select: enquirySelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.enquiry.count({ where }),
    ]);
    return buildPaginatedResponse(rows.map(toEnquiry), total, page, limit);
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
