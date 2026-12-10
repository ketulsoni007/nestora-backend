import { Injectable, NotFoundException } from '@nestjs/common';

import { buildPaginatedResponse, PaginatedResponseDto, PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { ListingStatus, ListingVisibility, UserStatus } from '../../generated/prisma/enums.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { PropertyListItemDto } from './dto/property-response.dto.js';
import { propertyListSelect, toPropertyListItem } from './property.mapper.js';

/**
 * Listings a user (buyer / tenant) can see, and therefore save or enquire
 * about: live, public, and owned by an agent who is still active. A blocked
 * or deactivated agent's listings disappear for buyers and come back,
 * untouched, when the agent is active again.
 */
export const userVisibleListing = {
  deletedAt: null,
  status: ListingStatus.active,
  visibility: ListingVisibility.public,
  agent: { status: UserStatus.active, deletedAt: null },
} satisfies Prisma.PropertyWhereInput;

/** The heart on a listing: save, unsave, and "My saved". */
@Injectable()
export class SavedPropertiesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Saving twice is fine: the second call changes nothing. */
  async save(userId: string, propertyId: string): Promise<void> {
    const visible = await this.prisma.property.count({
      where: { id: propertyId, ...userVisibleListing },
    });
    if (!visible) {
      throw new NotFoundException(`Property with id "${propertyId}" not found`);
    }

    await this.prisma.savedProperty.createMany({
      data: [{ userId, propertyId }],
      skipDuplicates: true,
    });
  }

  /** Unsaving something that isn't saved is fine too. */
  async unsave(userId: string, propertyId: string): Promise<void> {
    await this.prisma.savedProperty.deleteMany({ where: { userId, propertyId } });
  }

  /**
   * The user's saved listings, newest saved first. Listings that were
   * deleted, unpublished or made private since are left out (and come back
   * if they are published again).
   */
  async findMine(
    userId: string,
    { page, limit }: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<PropertyListItemDto>> {
    const where = { userId, property: userVisibleListing } satisfies Prisma.SavedPropertyWhereInput;

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.savedProperty.findMany({
        where,
        select: { property: { select: propertyListSelect } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.savedProperty.count({ where }),
    ]);

    return buildPaginatedResponse(
      rows.map((row) => toPropertyListItem(row.property, true)),
      total,
      page,
      limit,
    );
  }

  /** Which of these listings the user saved; one query for a whole page. */
  async savedIdsAmong(userId: string, propertyIds: string[]): Promise<Set<string>> {
    if (propertyIds.length === 0) return new Set();
    const rows = await this.prisma.savedProperty.findMany({
      where: { userId, propertyId: { in: propertyIds } },
      select: { propertyId: true },
    });
    return new Set(rows.map((row) => row.propertyId));
  }
}
