import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { buildPaginatedResponse, PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { UserRole, UserStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { formatReferenceCode } from '../properties/properties.constants.js';
import type { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import { MANAGED_ROLES, type ManagedRole, type UserQueryDto, type UserSort } from './dto/user-query.dto.js';
import type { ManagedUserDetailDto, ManagedUserDto, UserStatsDto } from './dto/user-response.dto.js';

type Actor = Pick<AuthenticatedUser, 'id' | 'role'>;

const managedUserSelect = {
  id: true,
  role: true,
  fullName: true,
  email: true,
  phone: true,
  avatarUrl: true,
  agencyName: true,
  status: true,
  blockedReason: true,
  lastLoginAt: true,
  createdAt: true,
  _count: {
    select: {
      savedProperties: true,
      enquiriesSent: true,
      enquiriesReceived: true,
      properties: { where: { deletedAt: null } },
    },
  },
} satisfies Prisma.UserSelect;

type ManagedUserRow = Prisma.UserGetPayload<{ select: typeof managedUserSelect }>;

const ORDER_BY: Record<UserSort, Prisma.UserOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }],
  oldest: [{ createdAt: 'asc' }],
  name: [{ fullName: 'asc' }],
  last_login: [{ lastLoginAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
};

const isManagedRole = (role: UserRole): role is ManagedRole =>
  (MANAGED_ROLES as readonly string[]).includes(role);

/** A plain object with the DTO's fields (spreading a class-typed value trips no-misused-spread). */
function toManagedUser(row: ManagedUserRow): Pick<ManagedUserDto, keyof ManagedUserDto> {
  const { _count, ...user } = row;
  return {
    ...user,
    counts: {
      saved: _count.savedProperties,
      enquiries: row.role === UserRole.agent ? _count.enquiriesReceived : _count.enquiriesSent,
      listings: _count.properties,
    },
  };
}

/**
 * Buyer and agent accounts for the admin panel. admin and superAdmin can read;
 * only superAdmin changes status. Admin accounts are never touched here.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  async findAll(query: UserQueryDto): Promise<PaginatedResponseDto<ManagedUserDto>> {
    const where: Prisma.UserWhereInput = { role: query.role, deletedAt: null };
    if (query.status) where.status = query.status;

    const search = query.search?.trim();
    if (search) {
      const contains = { contains: search, mode: 'insensitive' as const };
      where.OR = [{ fullName: contains }, { email: contains }, { phone: contains }, { agencyName: contains }];
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: managedUserSelect,
        orderBy: ORDER_BY[query.sort],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return buildPaginatedResponse(rows.map(toManagedUser), total, query.page, query.limit);
  }

  /** Counts per status, for the filter chips. */
  async stats(role: ManagedRole): Promise<UserStatsDto> {
    const groups = await this.prisma.user.groupBy({
      by: ['status'],
      where: { role, deletedAt: null },
      _count: { _all: true },
    });

    const stats: UserStatsDto = { total: 0, active: 0, blocked: 0, pending: 0, inactive: 0 };
    for (const group of groups) {
      stats[group.status] = group._count._all;
      stats.total += group._count._all;
    }
    return stats;
  }

  async findOne(id: string): Promise<ManagedUserDetailDto> {
    const row = await this.prisma.user.findFirst({
      where: { id, deletedAt: null, role: { in: [...MANAGED_ROLES] } },
      select: managedUserSelect,
    });
    if (!row) throw new NotFoundException(`User with id "${id}" not found`);

    const enquiries = await this.prisma.enquiry.findMany({
      where: row.role === UserRole.agent ? { agentId: id } : { userId: id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        status: true,
        createdAt: true,
        property: { select: { id: true, title: true, referenceNumber: true } },
      },
    });

    return {
      ...toManagedUser(row),
      recentEnquiries: enquiries.map((enquiry) => ({
        id: enquiry.id,
        status: enquiry.status,
        createdAt: enquiry.createdAt,
        propertyId: enquiry.property.id,
        referenceCode: formatReferenceCode(enquiry.property.referenceNumber),
        propertyTitle: enquiry.property.title,
      })),
    };
  }

  /**
   * Block (with a reason), unblock / approve, or deactivate. Anything but
   * active also ends the user's sessions, so they are signed out everywhere.
   */
  async updateStatus(id: string, dto: UpdateUserStatusDto, actor: Actor): Promise<ManagedUserDetailDto> {
    if (id === actor.id) throw new ForbiddenException("You can't change your own account status");

    const target = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { role: true, status: true },
    });
    if (!target || !isManagedRole(target.role)) {
      throw new NotFoundException(`User with id "${id}" not found`);
    }
    if (dto.status === UserStatus.blocked && !dto.reason) {
      throw new BadRequestException('A reason is required to block a user');
    }

    const blockedReason = dto.status === UserStatus.blocked ? (dto.reason ?? null) : null;

    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { status: dto.status, blockedReason } }),
      ...(dto.status === UserStatus.active ? [] : [this.prisma.userSession.deleteMany({ where: { userId: id } })]),
    ]);

    if (dto.status !== UserStatus.active) {
      this.realtime.accountStatusChanged(id, { status: dto.status, reason: blockedReason });
    } else if (target.status !== UserStatus.active) {
      await this.notifications.accountRestored(id, actor.id);
    }

    return this.findOne(id);
  }
}
