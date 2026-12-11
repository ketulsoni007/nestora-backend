import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { buildPaginatedResponse, PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import { FileUploadService } from '../../common/file-upload/file-upload.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ListingStatus,
  ListingVisibility,
  PropertyPurpose,
  PropertyType,
  RentPeriod,
  UserRole,
  UserStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  AGENT_OPTIONS_DEFAULT_LIMIT,
  AgentOptionsQueryDto,
} from './dto/agent-options-query.dto.js';
import { CreatePropertyDto } from './dto/create-property.dto.js';
import {
  AgentOptionDto,
  CategoryCountsDto,
  CityOptionDto,
  PropertyDetailDto,
  PropertyListItemDto,
} from './dto/property-response.dto.js';
import { PropertyQueryDto } from './dto/property-query.dto.js';
import { ReviewPropertyDto, UpdatePropertyStatusDto } from './dto/review-property.dto.js';
import { UpdatePropertyDto } from './dto/update-property.dto.js';
import { SavedPropertiesService, userVisibleListing } from './saved-properties.service.js';
import {
  MAX_PROPERTY_IMAGES,
  normalizePlaceName,
  parseReferenceCode,
  PROPERTY_IMAGES_BUCKET,
} from './properties.constants.js';
import {
  propertyDetailInclude,
  propertyListSelect,
  toPropertyDetail,
  toPropertyListItem,
} from './property.mapper.js';

type Actor = Pick<AuthenticatedUser, 'id' | 'role'>;

/** admin (view-only demo role) and superAdmin can SEE every listing. */
const canViewAll = (actor: Actor) =>
  actor.role === UserRole.admin || actor.role === UserRole.superAdmin;

/** Only superAdmin can CHANGE any listing (agents change their own). */
const isSuperAdmin = (actor: Actor) => actor.role === UserRole.superAdmin;

/** Statuses a listing has after it was published at least once. */
const PUBLISHED_STATUSES: ListingStatus[] = [
  ListingStatus.active,
  ListingStatus.inactive,
  ListingStatus.sold,
  ListingStatus.rented,
];

/** DTO keys that are not Property columns. */
const NON_COLUMN_KEYS = [
  'publish',
  'agentId',
  'amenityIds',
  'coverIndex',
  'removeImageIds',
  'imageOrder',
  'coverImageId',
  'coverNewIndex',
] as const;

/** Columns that only make sense for rentals. */
const RENT_ONLY_KEYS = ['rentPeriod', 'securityDeposit', 'preferredTenants'] as const;

type ColumnFields = Omit<UpdatePropertyDto, (typeof NON_COLUMN_KEYS)[number]>;

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fileUploadService: FileUploadService,
    private readonly savedProperties: SavedPropertiesService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Create

  async create(
    dto: CreatePropertyDto,
    images: Express.Multer.File[],
    actor: Actor,
  ): Promise<PropertyDetailDto> {
    if (images.length > MAX_PROPERTY_IMAGES) {
      throw new BadRequestException(`A property can have at most ${MAX_PROPERTY_IMAGES} images`);
    }
    const coverIndex = dto.coverIndex ?? 0;
    if (images.length > 0 && coverIndex >= images.length) {
      throw new BadRequestException('coverIndex must point to one of the uploaded images');
    }

    const agentId = await this.resolveOwner(dto.agentId, actor);
    const amenityIds = await this.validateAmenityIds(dto.amenityIds);

    const fields = this.prepareFields(this.pickColumns(dto), dto.purpose, null);
    this.assertConsistent(fields);

    // Admins publish directly; agents' listings wait for an admin.
    const status = dto.publish
      ? isSuperAdmin(actor)
        ? ListingStatus.active
        : ListingStatus.pending_review
      : ListingStatus.draft;

    const id = randomUUID();
    const urls = await this.uploadImages(images, id);

    try {
      await this.prisma.property.create({
        data: {
          ...(fields as Prisma.PropertyUncheckedCreateInput),
          id,
          agentId,
          status,
          publishedAt: status === ListingStatus.active ? new Date() : null,
          images: {
            create: urls.map((imageUrl, index) => ({
              imageUrl,
              sortOrder: index,
              isCover: index === coverIndex,
            })),
          },
          amenities: { create: amenityIds.map((amenityId) => ({ amenityId })) },
        },
      });
    } catch (error) {
      await this.deleteImages(urls);
      throw error;
    }

    const created = await this.findOne(id, actor);
    if (status === ListingStatus.pending_review) {
      await this.notifications.listingSubmitted({ agentId, propertyId: id, propertyTitle: created.title });
    }
    return created;
  }

  // ---------------------------------------------------------------------------
  // Read

  async findAll(
    query: PropertyQueryDto,
    actor: Actor,
  ): Promise<PaginatedResponseDto<PropertyListItemDto>> {
    const { page, limit, search, sort = 'newest' } = query;

    const where: Prisma.PropertyWhereInput = { deletedAt: null };

    if (canViewAll(actor)) {
      if (query.status) where.status = query.status;
      if (query.agentId) where.agentId = query.agentId;
    } else if (actor.role === UserRole.agent) {
      // Agents manage their own listings, in every status.
      where.agentId = actor.id;
      if (query.status) where.status = query.status;
    } else {
      Object.assign(where, userVisibleListing);
    }

    if (query.purpose) where.purpose = query.purpose;
    if (query.propertyType) where.propertyType = query.propertyType;
    if (query.furnishing) where.furnishing = query.furnishing;
    if (query.city) where.city = { equals: normalizePlaceName(query.city), mode: 'insensitive' };
    if (query.state) where.state = { equals: query.state, mode: 'insensitive' };
    if (query.minBedrooms !== undefined) where.bedrooms = { gte: query.minBedrooms };
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      where.price = {
        ...(query.minPrice !== undefined && { gte: query.minPrice }),
        ...(query.maxPrice !== undefined && { lte: query.maxPrice }),
      };
    }

    if (search) {
      const referenceNumber = parseReferenceCode(search);
      const contains = { contains: search, mode: 'insensitive' as const };
      where.OR = [
        { title: contains },
        { locality: contains },
        { city: contains },
        ...(referenceNumber !== null ? [{ referenceNumber }] : []),
      ];
    }

    const orderBy: Prisma.PropertyOrderByWithRelationInput[] =
      sort === 'price_asc'
        ? [{ price: 'asc' }, { createdAt: 'desc' }]
        : sort === 'price_desc'
          ? [{ price: 'desc' }, { createdAt: 'desc' }]
          : sort === 'oldest'
            ? [{ createdAt: 'asc' }]
            : [{ createdAt: 'desc' }];

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.property.findMany({
        where,
        select: propertyListSelect,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.property.count({ where }),
    ]);

    // Hearts on the cards: only users save listings.
    const savedIds =
      actor.role === UserRole.user
        ? await this.savedProperties.savedIdsAmong(actor.id, rows.map((row) => row.id))
        : new Set<string>();

    return buildPaginatedResponse(
      rows.map((row) => toPropertyListItem(row, savedIds.has(row.id))),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string, actor: Actor): Promise<PropertyDetailDto> {
    const row = await this.prisma.property.findFirst({
      where: { id, deletedAt: null },
      include: propertyDetailInclude,
    });

    const isPublic =
      !!row && row.status === ListingStatus.active && row.visibility === ListingVisibility.public;
    const canSee =
      row &&
      (canViewAll(actor) ||
        row.agentId === actor.id ||
        // Buyers: also only while the listing's agent is active.
        (isPublic &&
          (await this.prisma.user.count({
            where: { id: row.agentId, status: UserStatus.active, deletedAt: null },
          })) > 0));

    // Hidden listings look the same as missing ones to people who can't see them.
    if (!row || !canSee) {
      throw new NotFoundException(`Property with id "${id}" not found`);
    }

    const isSaved =
      actor.role === UserRole.user &&
      (await this.savedProperties.savedIdsAmong(actor.id, [row.id])).has(row.id);

    return toPropertyDetail(row, isSaved);
  }

  /** Cities that have listings the actor can see, most listings first (filter chips). */
  /** Listings the caller can see, for counts: everything (admins), their own (agents) or live public ones (buyers). */
  private visibleTo(actor: Actor): Prisma.PropertyWhereInput {
    return canViewAll(actor)
      ? { deletedAt: null }
      : actor.role === UserRole.agent
        ? { deletedAt: null, agentId: actor.id }
        : userVisibleListing;
  }

  async findCities(actor: Actor): Promise<CityOptionDto[]> {
    const where = this.visibleTo(actor);

    const groups = await this.prisma.property.groupBy({
      by: ['city'],
      where,
      _count: { _all: true },
      orderBy: { _count: { city: 'desc' } },
      take: 30,
    });
    return groups.map((group) => ({ city: group.city, count: group._count._all }));
  }

  /** Counts for the home screen's Buy / Rent / Plots / Commercial buttons. */
  async categoryCounts(actor: Actor): Promise<CategoryCountsDto> {
    const where = this.visibleTo(actor);
    const [total, sale, rent, plot, commercial] = await Promise.all([
      this.prisma.property.count({ where }),
      this.prisma.property.count({ where: { ...where, purpose: PropertyPurpose.sale } }),
      this.prisma.property.count({ where: { ...where, purpose: PropertyPurpose.rent } }),
      this.prisma.property.count({ where: { ...where, propertyType: PropertyType.plot } }),
      this.prisma.property.count({ where: { ...where, propertyType: PropertyType.commercial } }),
    ]);
    return { total, sale, rent, plot, commercial };
  }

  /** Active agents for the form's agent picker, searched in the database and capped. */
  async findAgentOptions(query: AgentOptionsQueryDto): Promise<AgentOptionDto[]> {
    const limit = query.limit ?? AGENT_OPTIONS_DEFAULT_LIMIT;
    const search = query.search?.trim();
    const activeAgent = query.includeInactive
      ? { role: UserRole.agent, deletedAt: null }
      : { role: UserRole.agent, status: UserStatus.active, deletedAt: null };
    const select = { id: true, fullName: true, agencyName: true, avatarUrl: true } as const;

    const agents = await this.prisma.user.findMany({
      where: search
        ? {
            ...activeAgent,
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { agencyName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : activeAgent,
      select,
      orderBy: { fullName: 'asc' },
      take: limit,
    });

    // Keep the selected agent in the unfiltered list so the form can show its name.
    if (search || !query.selectedId || agents.some((agent) => agent.id === query.selectedId)) {
      return agents;
    }
    const selected = await this.prisma.user.findFirst({
      where: { ...activeAgent, id: query.selectedId },
      select,
    });
    return selected ? [selected, ...agents.slice(0, limit - 1)] : agents;
  }

  // ---------------------------------------------------------------------------
  // Update

  async update(
    id: string,
    dto: UpdatePropertyDto,
    newImages: Express.Multer.File[],
    actor: Actor,
  ): Promise<PropertyDetailDto> {
    const existing = await this.loadForWrite(id, actor);

    // ---- images: what stays, in which order, which one is the cover
    const removeIds = new Set(dto.removeImageIds ?? []);
    for (const removeId of removeIds) {
      if (!existing.images.some((image) => image.id === removeId)) {
        throw new BadRequestException(`Image "${removeId}" does not belong to this property`);
      }
    }
    const kept = existing.images.filter((image) => !removeIds.has(image.id));

    if (kept.length + newImages.length > MAX_PROPERTY_IMAGES) {
      throw new BadRequestException(
        `A property can have at most ${MAX_PROPERTY_IMAGES} images (it would have ${kept.length + newImages.length})`,
      );
    }
    if (dto.coverNewIndex !== undefined && dto.coverNewIndex >= newImages.length) {
      throw new BadRequestException('coverNewIndex must point to one of the uploaded images');
    }
    if (dto.coverImageId && !kept.some((image) => image.id === dto.coverImageId)) {
      throw new BadRequestException('coverImageId must be one of the kept images');
    }

    const order = dto.imageOrder ?? [];
    for (const imageId of order) {
      if (!kept.some((image) => image.id === imageId)) {
        throw new BadRequestException(`imageOrder contains an unknown or removed image "${imageId}"`);
      }
    }
    const orderedKept = [
      ...order.map((imageId) => kept.find((image) => image.id === imageId)!),
      ...kept.filter((image) => !order.includes(image.id)),
    ];

    // Cover: a new upload, else a chosen kept image, else the current cover if
    // it stays, else the first image.
    const currentCover = kept.find((image) => image.isCover);
    const coverKeptId =
      dto.coverNewIndex !== undefined ? null : (dto.coverImageId ?? currentCover?.id ?? null);
    const coverNewIndex =
      dto.coverNewIndex ?? (coverKeptId === null && orderedKept.length === 0 ? 0 : null);
    const firstKeptIsCover = coverKeptId === null && coverNewIndex === null;

    // ---- owner and amenities
    let agentId: string | undefined;
    if (dto.agentId && dto.agentId !== existing.agentId) {
      if (!isSuperAdmin(actor)) {
        throw new ForbiddenException('Only admins can move a listing to another agent');
      }
      agentId = await this.resolveOwner(dto.agentId, actor);
    }
    const amenityIds =
      dto.amenityIds !== undefined ? await this.validateAmenityIds(dto.amenityIds) : undefined;

    // ---- column values
    const purpose = dto.purpose ?? existing.purpose;
    const fields = this.prepareFields(this.pickColumns(dto), purpose, existing.rentPeriod);
    this.assertConsistent({ ...existing, ...fields });

    // ---- status
    const contentChanged =
      Object.keys(this.pickColumns(dto)).length > 0 ||
      agentId !== undefined ||
      amenityIds !== undefined ||
      newImages.length > 0 ||
      removeIds.size > 0 ||
      order.length > 0 ||
      dto.coverImageId !== undefined ||
      dto.coverNewIndex !== undefined;

    const statusData = this.nextStatusOnEdit(existing, dto.publish, contentChanged, actor);

    // ---- write
    const urls = await this.uploadImages(newImages, id);

    try {
      await this.prisma.$transaction(async (tx) => {
        if (removeIds.size > 0) {
          await tx.propertyImage.deleteMany({ where: { id: { in: [...removeIds] }, propertyId: id } });
        }

        for (const [index, image] of orderedKept.entries()) {
          await tx.propertyImage.update({
            where: { id: image.id },
            data: {
              sortOrder: index,
              isCover: image.id === coverKeptId || (firstKeptIsCover && index === 0),
            },
          });
        }

        if (urls.length > 0) {
          await tx.propertyImage.createMany({
            data: urls.map((imageUrl, index) => ({
              propertyId: id,
              imageUrl,
              sortOrder: orderedKept.length + index,
              isCover: index === coverNewIndex,
            })),
          });
        }

        if (amenityIds !== undefined) {
          await tx.propertyAmenity.deleteMany({ where: { propertyId: id } });
          if (amenityIds.length > 0) {
            await tx.propertyAmenity.createMany({
              data: amenityIds.map((amenityId) => ({ propertyId: id, amenityId })),
            });
          }
        }

        await tx.property.update({
          where: { id },
          data: {
            ...(fields as Prisma.PropertyUncheckedUpdateInput),
            ...(agentId !== undefined && { agentId }),
            ...statusData,
          },
        });
      });
    } catch (error) {
      await this.deleteImages(urls);
      throw error;
    }

    // Saved: now the removed files can go.
    await this.deleteImages(
      existing.images.filter((image) => removeIds.has(image.id)).map((image) => image.imageUrl),
    );

    const updated = await this.findOne(id, actor);
    await this.notifyStatusMove(existing.status, statusData.status, {
      agentId: agentId ?? existing.agentId,
      actorId: actor.id,
      propertyId: id,
      propertyTitle: updated.title,
    });
    return updated;
  }

  /** Admin approves or rejects a listing that is waiting for review. */
  async review(id: string, dto: ReviewPropertyDto, actor: Actor): Promise<PropertyDetailDto> {
    const existing = await this.loadForWrite(id, actor);

    if (existing.status !== ListingStatus.pending_review) {
      throw new ConflictException('Only listings waiting for review can be approved or rejected');
    }

    const now = new Date();
    await this.prisma.property.update({
      where: { id },
      data:
        dto.action === 'approve'
          ? {
              status: ListingStatus.active,
              publishedAt: existing.publishedAt ?? now,
              reviewedById: actor.id,
              reviewedAt: now,
              rejectionReason: null,
            }
          : {
              status: ListingStatus.rejected,
              reviewedById: actor.id,
              reviewedAt: now,
              rejectionReason: dto.reason,
            },
    });

    const reviewed = await this.findOne(id, actor);
    await this.notifications.listingReviewed({
      agentId: existing.agentId,
      actorId: actor.id,
      propertyId: id,
      propertyTitle: reviewed.title,
      approved: dto.action === 'approve',
      reason: dto.action === 'approve' ? null : dto.reason,
    });
    return reviewed;
  }

  /** Hide / show again / mark sold or rented. Needs no review. */
  async updateStatus(
    id: string,
    { status }: UpdatePropertyStatusDto,
    actor: Actor,
  ): Promise<PropertyDetailDto> {
    const existing = await this.loadForWrite(id, actor);

    if (!PUBLISHED_STATUSES.includes(existing.status)) {
      throw new ConflictException(
        isSuperAdmin(actor)
          ? 'Publish the listing first'
          : 'This listing has not been approved yet',
      );
    }
    if (status === ListingStatus.sold && existing.purpose !== PropertyPurpose.sale) {
      throw new BadRequestException('Only listings for sale can be marked as sold');
    }
    if (status === ListingStatus.rented && existing.purpose !== PropertyPurpose.rent) {
      throw new BadRequestException('Only listings for rent can be marked as rented');
    }

    await this.prisma.property.update({
      where: { id },
      data: {
        status,
        ...(status === ListingStatus.active && !existing.publishedAt && { publishedAt: new Date() }),
      },
    });

    return this.findOne(id, actor);
  }

  // ---------------------------------------------------------------------------
  // Delete

  /** Soft delete: the row and its images stay, hidden everywhere. */
  async remove(id: string, actor: Actor): Promise<void> {
    await this.loadForWrite(id, actor);
    await this.prisma.property.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  // ---------------------------------------------------------------------------
  // Helpers

  /** Loads a listing the actor may change (superAdmin: any, agents: their own). */
  private async loadForWrite(id: string, actor: Actor) {
    const row = await this.prisma.property.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        agentId: true,
        status: true,
        purpose: true,
        rentPeriod: true,
        publishedAt: true,
        floorNumber: true,
        totalFloors: true,
        carpetArea: true,
        builtUpArea: true,
        images: {
          select: { id: true, imageUrl: true, isCover: true, sortOrder: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    if (!row) {
      throw new NotFoundException(`Property with id "${id}" not found`);
    }
    if (!isSuperAdmin(actor) && row.agentId !== actor.id) {
      throw new ForbiddenException('You can only manage your own listings');
    }

    return {
      ...row,
      carpetArea: row.carpetArea?.toNumber() ?? null,
      builtUpArea: row.builtUpArea?.toNumber() ?? null,
    };
  }

  /**
   * Status after an edit:
   *  - admin: publish=true puts a draft / pending / rejected listing live
   *    (approving it), publish=false takes it back to draft.
   *  - agent: any content change to a listing an admin has seen sends it
   *    back for review; a draft is sent with publish=true. Sold and rented
   *    listings keep their status.
   */
  private nextStatusOnEdit(
    existing: { status: ListingStatus; publishedAt: Date | null },
    publish: boolean | undefined,
    contentChanged: boolean,
    actor: Actor,
  ): Prisma.PropertyUncheckedUpdateInput {
    const { status } = existing;
    const now = new Date();

    if (isSuperAdmin(actor)) {
      if (publish === true && !PUBLISHED_STATUSES.includes(status)) {
        return {
          status: ListingStatus.active,
          publishedAt: existing.publishedAt ?? now,
          ...(status !== ListingStatus.draft && {
            reviewedById: actor.id,
            reviewedAt: now,
            rejectionReason: null,
          }),
        };
      }
      if (publish === false && status !== ListingStatus.draft) {
        return { status: ListingStatus.draft };
      }
      return {};
    }

    if (status === ListingStatus.sold || status === ListingStatus.rented) return {};

    const toReview = { status: ListingStatus.pending_review, rejectionReason: null };

    if (status === ListingStatus.draft) {
      return publish === true ? toReview : {};
    }
    if (publish === false) {
      return { status: ListingStatus.draft };
    }
    return contentChanged || publish === true ? toReview : {};
  }

  /**
   * Notifications for a status change made by an edit: an agent sending a
   * listing for review tells the admins; an admin publishing a listing that was
   * waiting (or rejected) counts as approving it.
   */
  private async notifyStatusMove(
    from: ListingStatus,
    to: Prisma.PropertyUncheckedUpdateInput['status'],
    e: { agentId: string; actorId: string; propertyId: string; propertyTitle: string },
  ) {
    if (to === ListingStatus.pending_review && from !== ListingStatus.pending_review) {
      await this.notifications.listingSubmitted(e);
    } else if (
      to === ListingStatus.active &&
      (from === ListingStatus.pending_review || from === ListingStatus.rejected)
    ) {
      await this.notifications.listingReviewed({ ...e, approved: true });
    }
  }

  /** The listing's owner: admins must pick an active agent, agents own theirs. */
  private async resolveOwner(agentId: string | undefined, actor: Actor): Promise<string> {
    if (!isSuperAdmin(actor)) {
      return actor.id;
    }
    if (!agentId) {
      throw new BadRequestException('agentId is required: choose the agent this listing belongs to');
    }

    const agent = await this.prisma.user.findFirst({
      where: { id: agentId, role: UserRole.agent, status: UserStatus.active, deletedAt: null },
      select: { id: true },
    });
    if (!agent) {
      throw new BadRequestException('agentId must be an active agent');
    }
    return agent.id;
  }

  private async validateAmenityIds(ids: string[] | undefined): Promise<string[]> {
    const unique = [...new Set(ids ?? [])];
    if (unique.length === 0) return [];

    const found = await this.prisma.amenity.count({ where: { id: { in: unique } } });
    if (found !== unique.length) {
      throw new BadRequestException('One or more amenities do not exist');
    }
    return unique;
  }

  /** Only the DTO keys that are Property columns, and only those sent. */
  private pickColumns(dto: CreatePropertyDto | UpdatePropertyDto): ColumnFields {
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(dto)) {
      if (value === undefined) continue;
      if ((NON_COLUMN_KEYS as readonly string[]).includes(key)) continue;
      fields[key] = value;
    }
    return fields as ColumnFields;
  }

  /**
   * Tidies values before saving: place names, the date, and rent-only fields
   * (cleared for sale; rentPeriod defaults to monthly for rent).
   */
  private prepareFields(
    fields: ColumnFields,
    purpose: PropertyPurpose,
    currentRentPeriod: RentPeriod | null,
  ): Record<string, unknown> {
    const data: Record<string, unknown> = { ...fields };

    if (typeof fields.city === 'string') data.city = normalizePlaceName(fields.city);
    if (typeof fields.locality === 'string') data.locality = normalizePlaceName(fields.locality);
    if (fields.availableFrom !== undefined) {
      data.availableFrom = fields.availableFrom ? new Date(`${fields.availableFrom}T00:00:00Z`) : null;
    }

    if (purpose === PropertyPurpose.sale) {
      for (const key of RENT_ONLY_KEYS) data[key] = null;
    } else if (fields.rentPeriod === null || (fields.rentPeriod === undefined && !currentRentPeriod)) {
      data.rentPeriod = RentPeriod.monthly;
    }

    return data;
  }

  private assertConsistent(values: {
    floorNumber?: unknown;
    totalFloors?: unknown;
    carpetArea?: unknown;
    builtUpArea?: unknown;
  }) {
    const { floorNumber, totalFloors, carpetArea, builtUpArea } = values;
    if (typeof floorNumber === 'number' && typeof totalFloors === 'number' && floorNumber > totalFloors) {
      throw new BadRequestException('floorNumber cannot be higher than totalFloors');
    }
    if (typeof carpetArea === 'number' && typeof builtUpArea === 'number' && carpetArea > builtUpArea) {
      throw new BadRequestException('carpetArea cannot be larger than builtUpArea');
    }
  }

  private async uploadImages(files: Express.Multer.File[], propertyId: string): Promise<string[]> {
    if (files.length === 0) return [];

    // If one upload fails, remove the ones that worked so nothing is orphaned.
    const results = await Promise.allSettled(
      files.map((file) => this.fileUploadService.uploadFile(file, PROPERTY_IMAGES_BUCKET, propertyId)),
    );
    const uploaded = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) {
      await this.deleteImages(uploaded);
      throw failed.reason;
    }
    return uploaded;
  }

  private async deleteImages(urls: string[]): Promise<void> {
    await Promise.all(urls.map((url) => this.fileUploadService.deleteFile(url, PROPERTY_IMAGES_BUCKET)));
  }
}
