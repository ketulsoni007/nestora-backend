import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { ToNumber, ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';
import {
  FurnishingStatus,
  ListingStatus,
  PropertyPurpose,
  PropertyType,
} from '../../../generated/prisma/enums.js';

export const PROPERTY_SORTS = ['newest', 'oldest', 'price_asc', 'price_desc'] as const;
export type PropertySort = (typeof PROPERTY_SORTS)[number];

export class PropertyQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: 'prahlad',
    description: 'Matches title, locality or city. A reference code (NST-00042) finds that listing.',
  })
  @IsOptional()
  @ToTrimmedString()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: PropertyPurpose })
  @IsOptional()
  @IsEnum(PropertyPurpose)
  purpose?: PropertyPurpose;

  @ApiPropertyOptional({ enum: PropertyType })
  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;

  @ApiPropertyOptional({
    enum: ListingStatus,
    description: 'Admins and agents only. Users always get active listings.',
  })
  @IsOptional()
  @IsEnum(ListingStatus)
  status?: ListingStatus;

  @ApiPropertyOptional({ example: 'Ahmedabad' })
  @IsOptional()
  @ToTrimmedString()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'Gujarat' })
  @IsOptional()
  @ToTrimmedString()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiPropertyOptional({ example: 5000000 })
  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ example: 20000000 })
  @IsOptional()
  @ToNumber()
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ example: 2, description: 'At least this many bedrooms' })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @Max(50)
  minBedrooms?: number;

  @ApiPropertyOptional({ enum: FurnishingStatus })
  @IsOptional()
  @IsEnum(FurnishingStatus)
  furnishing?: FurnishingStatus;

  @ApiPropertyOptional({ description: 'Admins only: listings of one agent.' })
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @ApiPropertyOptional({ enum: PROPERTY_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(PROPERTY_SORTS)
  sort?: PropertySort;
}
