import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreateAmenityDto } from './dto/create-amenity.dto.js';
import { UpdateAmenityDto } from './dto/update-amenity.dto.js';
import { AmenityResponseDto } from './dto/amenity-response.dto.js';
import { FileUploadService } from '../../common/file-upload/file-upload.service.js';
import { AmenityOptionDto } from './dto/amenity-option.dto.js';
import { buildPaginatedResponse, PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import { AmenityQueryDto } from './dto/amenity-query.dto.js';

const AMENITIES_BUCKET = 'amenities';

@Injectable()
export class AmenitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fileUploadService: FileUploadService,
  ) { }

  async create(
    createAmenityDto: CreateAmenityDto,
    amenityImage?: Express.Multer.File,
  ): Promise<AmenityResponseDto> {
    const { name, ...rest } = createAmenityDto;

    await this.ensureNameIsAvailable(name);

    const id = randomUUID();

    const imageUrl = amenityImage
      ? await this.fileUploadService.uploadFile(
        amenityImage,
        AMENITIES_BUCKET,
        id,
      )
      : null;

    try {
      return await this.prisma.amenity.create({
        data: {
          ...rest,
          id,
          name,
          imageUrl,
        },
      });
    } catch (error) {
      if (imageUrl) {
        await this.fileUploadService.deleteFile(imageUrl, AMENITIES_BUCKET);
      }

      this.rethrowIfUniqueViolation(error, name);
      throw error;
    }
  }

  async findAll(
    { page, limit, search, status = 'all' }: AmenityQueryDto,
    includeInactive = false,
  ): Promise<PaginatedResponseDto<AmenityResponseDto>> {
    const statusFilter =
      status === 'active'
        ? { isActive: true }
        : status === 'inactive'
          ? { isActive: false }
          : includeInactive
            ? {}
            : { isActive: true };

    const where = {
      ...(status === 'inactive' && !includeInactive
        ? { isActive: true }
        : statusFilter),
      ...(search
        ? {
          name: {
            contains: search,
            mode: 'insensitive' as const,
          },
        }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.amenity.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.amenity.count({ where }),
    ]);

    return buildPaginatedResponse(data, total, page, limit);
  }

  async findOne(id: string): Promise<AmenityResponseDto> {
    const amenity = await this.prisma.amenity.findUnique({ where: { id } });

    if (!amenity) {
      throw new NotFoundException(`Amenity with id "${id}" not found`);
    }

    return amenity;
  }

  async update(
    id: string,
    updateAmenityDto: UpdateAmenityDto,
    amenityImage?: Express.Multer.File,
  ): Promise<AmenityResponseDto> {
    const existing = await this.findOne(id);

    const { name, removeImage, ...rest } = updateAmenityDto;

    if (name && name !== existing.name) {
      await this.ensureNameIsAvailable(name);
    }

    const uploadedUrl = amenityImage
      ? await this.fileUploadService.uploadFile(
        amenityImage,
        AMENITIES_BUCKET,
        id,
      )
      : null;

    let newImageUrl: string | null | undefined;
    if (uploadedUrl) {
      newImageUrl = uploadedUrl;
    } else if (removeImage) {
      newImageUrl = null;
    }

    let updated: AmenityResponseDto;

    try {
      updated = await this.prisma.amenity.update({
        where: { id },
        data: {
          ...rest,
          name,
          imageUrl: newImageUrl,
        },
      });
    } catch (error) {
      if (uploadedUrl) {
        await this.fileUploadService.deleteFile(uploadedUrl, AMENITIES_BUCKET);
      }

      if (name) {
        this.rethrowIfUniqueViolation(error, name);
      }
      throw error;
    }

    // DB write succeeded: remove the old image if it was replaced or cleared.
    if (newImageUrl !== undefined && existing.imageUrl) {
      await this.fileUploadService.deleteFile(
        existing.imageUrl,
        AMENITIES_BUCKET,
      );
    }

    return updated;
  }

  async remove(id: string): Promise<{ message: string }> {
    const existing = await this.findOne(id);

    // PropertyAmenity uses onDelete: Restrict, so an amenity in use cannot be deleted.
    const usageCount = await this.prisma.propertyAmenity.count({
      where: { amenityId: id },
    });

    if (usageCount > 0) {
      throw new ConflictException(
        `Amenity is used by ${usageCount} ${usageCount === 1 ? 'property' : 'properties'}. Deactivate it instead of deleting.`,
      );
    }

    await this.prisma.amenity.delete({ where: { id } });

    if (existing.imageUrl) {
      await this.fileUploadService.deleteFile(
        existing.imageUrl,
        AMENITIES_BUCKET,
      );
    }
    return {
      message: 'Amenity Deleted Successfully'
    }
  }

  async findOptions(): Promise<AmenityOptionDto[]> {
    return this.prisma.amenity.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        imageUrl: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  private async ensureNameIsAvailable(name: string): Promise<void> {
    const existing = await this.prisma.amenity.findUnique({
      where: { name },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(`Amenity with name "${name}" already exists`);
    }
  }

  private rethrowIfUniqueViolation(error: unknown, name: string): void {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      throw new ConflictException(`Amenity with name "${name}" already exists`);
    }
  }
}