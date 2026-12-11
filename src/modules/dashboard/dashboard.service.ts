import { Injectable } from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { EnquiryStatus, ListingStatus, UserRole, UserStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  ActivityItemDto,
  AgentDashboardDto,
  DashboardDto,
  DashboardRange,
  DashboardTrendDto,
  StatusCountDto,
} from './dto/dashboard.dto.js';

/** Days are counted in India time: the app's users are in India. */
const TIME_ZONE = 'Asia/Kolkata';
const TZ_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_LIMIT = 10;
const WAITING_LIMIT = 3;
const OPEN_ENQUIRY = { in: [EnquiryStatus.new, EnquiryStatus.in_progress] };

/** Fixed order, so the chart's rows never move. */
const STATUS_ORDER: ListingStatus[] = [
  ListingStatus.active,
  ListingStatus.pending_review,
  ListingStatus.draft,
  ListingStatus.rejected,
  ListingStatus.inactive,
  ListingStatus.sold,
  ListingStatus.rented,
];

const MEMBER_ROLES = [UserRole.user, UserRole.agent];

type DayCount = { day: string; count: number };

/** The days of the range as YYYY-MM-DD (India time), oldest first, and the UTC instant the first one starts. */
function rangeDays(days: number): { since: Date; labels: string[] } {
  const nowIst = new Date(Date.now() + TZ_OFFSET_MS);
  const todayStartUtc = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate());
  const labels = Array.from({ length: days }, (_, index) =>
    new Date(todayStartUtc - (days - 1 - index) * DAY_MS).toISOString().slice(0, 10),
  );
  return { since: new Date(todayStartUtc - (days - 1) * DAY_MS - TZ_OFFSET_MS), labels };
}

function fill(labels: string[], rows: DayCount[]): number[] {
  const byDay = new Map(rows.map((row) => [row.day, row.count]));
  return labels.map((label) => byDay.get(label) ?? 0);
}

/** Platform overview for the admin home screen. Read-only, so both admin roles can see it. */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(days: DashboardRange): Promise<DashboardDto> {
    const { since, labels } = rangeDays(days);
    const recent = { gte: since };

    const [
      buyers,
      buyersRecent,
      agents,
      agentsRecent,
      agentsPending,
      listingGroups,
      listingsRecent,
      enquiryGroups,
      enquiriesRecent,
      trend,
      activity,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.user, deletedAt: null } }),
      this.prisma.user.count({ where: { role: UserRole.user, deletedAt: null, createdAt: recent } }),
      this.prisma.user.count({ where: { role: UserRole.agent, deletedAt: null } }),
      this.prisma.user.count({ where: { role: UserRole.agent, deletedAt: null, createdAt: recent } }),
      this.prisma.user.count({ where: { role: UserRole.agent, deletedAt: null, status: UserStatus.pending } }),
      this.prisma.property.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } }),
      this.prisma.property.count({ where: { deletedAt: null, createdAt: recent } }),
      this.prisma.enquiry.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.enquiry.count({ where: { createdAt: recent } }),
      this.trend(since, labels),
      this.activity(),
    ]);

    const listingCount = new Map(listingGroups.map((group) => [group.status, group._count._all]));
    const enquiryCount = new Map(enquiryGroups.map((group) => [group.status, group._count._all]));
    const listingsByStatus: StatusCountDto[] = STATUS_ORDER.map((status) => ({
      status,
      count: listingCount.get(status) ?? 0,
    }));
    const newEnquiries = enquiryCount.get(EnquiryStatus.new) ?? 0;

    return {
      days,
      totals: {
        buyers: { total: buyers, recent: buyersRecent },
        agents: { total: agents, recent: agentsRecent, pending: agentsPending },
        listings: {
          total: listingsByStatus.reduce((sum, row) => sum + row.count, 0),
          recent: listingsRecent,
          live: listingCount.get(ListingStatus.active) ?? 0,
          pendingReview: listingCount.get(ListingStatus.pending_review) ?? 0,
        },
        enquiries: {
          total: [...enquiryCount.values()].reduce((sum, count) => sum + count, 0),
          recent: enquiriesRecent,
          open: newEnquiries + (enquiryCount.get(EnquiryStatus.in_progress) ?? 0),
          new: newEnquiries,
        },
      },
      listingsByStatus,
      trend,
      activity,
    };
  }

  /** The agent's own home screen: their listings, enquiries, buyers and saves. */
  async agentOverview(agentId: string): Promise<AgentDashboardDto> {
    const weekAgo = { gte: new Date(Date.now() - 7 * DAY_MS) };
    const mine = { agentId, deletedAt: null };
    const live = { ...mine, status: ListingStatus.active };

    const [
      listingGroups,
      listingsThisWeek,
      enquiryGroups,
      enquiriesThisWeek,
      activeClients,
      clientsThisWeek,
      saves,
      savesThisWeek,
      waiting,
    ] = await Promise.all([
      this.prisma.property.groupBy({ by: ['status'], where: mine, _count: { _all: true } }),
      this.prisma.property.count({ where: { ...mine, createdAt: weekAgo } }),
      this.prisma.enquiry.groupBy({ by: ['status'], where: { agentId }, _count: { _all: true } }),
      this.prisma.enquiry.count({ where: { agentId, createdAt: weekAgo } }),
      this.prisma.enquiry.findMany({
        where: { agentId, status: OPEN_ENQUIRY },
        distinct: ['userId'],
        select: { userId: true },
      }),
      this.prisma.enquiry.findMany({
        where: { agentId, createdAt: weekAgo },
        distinct: ['userId'],
        select: { userId: true },
      }),
      this.prisma.savedProperty.count({ where: { property: live } }),
      this.prisma.savedProperty.count({ where: { property: live, createdAt: weekAgo } }),
      this.prisma.enquiry.findMany({
        where: { agentId, status: EnquiryStatus.new },
        orderBy: { createdAt: 'asc' },
        take: WAITING_LIMIT,
        select: {
          id: true,
          createdAt: true,
          user: { select: { fullName: true, avatarUrl: true } },
          property: { select: { title: true } },
        },
      }),
    ]);

    const listingCount = new Map(listingGroups.map((group) => [group.status, group._count._all]));
    const enquiryCount = new Map(enquiryGroups.map((group) => [group.status, group._count._all]));
    const newEnquiries = enquiryCount.get(EnquiryStatus.new) ?? 0;

    return {
      listings: {
        total: listingGroups.reduce((total, group) => total + group._count._all, 0),
        live: listingCount.get(ListingStatus.active) ?? 0,
        pendingReview: listingCount.get(ListingStatus.pending_review) ?? 0,
        rejected: listingCount.get(ListingStatus.rejected) ?? 0,
        draft: listingCount.get(ListingStatus.draft) ?? 0,
        thisWeek: listingsThisWeek,
      },
      enquiries: {
        new: newEnquiries,
        open: newEnquiries + (enquiryCount.get(EnquiryStatus.in_progress) ?? 0),
        thisWeek: enquiriesThisWeek,
      },
      clients: { active: activeClients.length, thisWeek: clientsThisWeek.length },
      saves: { total: saves, thisWeek: savesThisWeek },
      waiting: waiting.map((enquiry) => ({
        id: enquiry.id,
        buyerName: enquiry.user.fullName,
        buyerAvatarUrl: enquiry.user.avatarUrl,
        propertyTitle: enquiry.property.title,
        createdAt: enquiry.createdAt,
      })),
    };
  }

  /** New listings, enquiries and sign-ups per day. Days with none are 0. */
  private async trend(since: Date, labels: string[]): Promise<DashboardTrendDto> {
    // created_at is a UTC timestamp without zone: read it as UTC, then shift to India time.
    const day = Prisma.sql`to_char((created_at AT TIME ZONE 'UTC') AT TIME ZONE ${TIME_ZONE}, 'YYYY-MM-DD')`;

    const [listings, enquiries, signups] = await Promise.all([
      this.prisma.$queryRaw<DayCount[]>`
        SELECT ${day} AS "day", COUNT(*)::int AS "count"
        FROM properties
        WHERE deleted_at IS NULL AND created_at >= ${since}
        GROUP BY 1`,
      this.prisma.$queryRaw<DayCount[]>`
        SELECT ${day} AS "day", COUNT(*)::int AS "count"
        FROM enquiries
        WHERE created_at >= ${since}
        GROUP BY 1`,
      this.prisma.$queryRaw<DayCount[]>`
        SELECT ${day} AS "day", COUNT(*)::int AS "count"
        FROM users
        WHERE deleted_at IS NULL AND role IN ('user', 'agent') AND created_at >= ${since}
        GROUP BY 1`,
    ]);

    return {
      days: labels,
      listings: fill(labels, listings),
      enquiries: fill(labels, enquiries),
      signups: fill(labels, signups),
    };
  }

  /** The latest sign-ups, listings and enquiries, newest first. */
  private async activity(): Promise<ActivityItemDto[]> {
    const person = { select: { fullName: true, avatarUrl: true } } as const;

    const [users, listings, enquiries] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: { in: MEMBER_ROLES }, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: ACTIVITY_LIMIT,
        select: { id: true, fullName: true, avatarUrl: true, role: true, createdAt: true },
      }),
      this.prisma.property.findMany({
        // Drafts are the agent's own work in progress, not activity yet.
        where: { deletedAt: null, status: { not: ListingStatus.draft } },
        orderBy: { createdAt: 'desc' },
        take: ACTIVITY_LIMIT,
        select: { id: true, title: true, status: true, createdAt: true, agent: person },
      }),
      this.prisma.enquiry.findMany({
        orderBy: { createdAt: 'desc' },
        take: ACTIVITY_LIMIT,
        select: { id: true, createdAt: true, user: person, property: { select: { title: true } } },
      }),
    ]);

    const items: ActivityItemDto[] = [
      ...users.map(
        (user): ActivityItemDto => ({
          key: `user:${user.id}`,
          type: user.role === UserRole.agent ? 'agent_joined' : 'buyer_joined',
          at: user.createdAt,
          actorName: user.fullName,
          actorAvatarUrl: user.avatarUrl,
          targetId: user.id,
          title: null,
          listingStatus: null,
        }),
      ),
      ...listings.map(
        (listing): ActivityItemDto => ({
          key: `listing:${listing.id}`,
          type: 'listing_created',
          at: listing.createdAt,
          actorName: listing.agent.fullName,
          actorAvatarUrl: listing.agent.avatarUrl,
          targetId: listing.id,
          title: listing.title,
          listingStatus: listing.status,
        }),
      ),
      ...enquiries.map(
        (enquiry): ActivityItemDto => ({
          key: `enquiry:${enquiry.id}`,
          type: 'enquiry_sent',
          at: enquiry.createdAt,
          actorName: enquiry.user.fullName,
          actorAvatarUrl: enquiry.user.avatarUrl,
          targetId: enquiry.id,
          title: enquiry.property.title,
          listingStatus: null,
        }),
      ),
    ];

    return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, ACTIVITY_LIMIT);
  }
}
