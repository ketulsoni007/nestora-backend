// Place at: src/modules/amenities/dto/amenity-query.dto.ts
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

export class AmenityQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: 'gym',
    description: 'Search amenities by name (case-insensitive, partial match)',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description:
      'Include inactive amenities. Only honored for admin and superAdmin; ignored for other roles.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' || value === true
      ? true
      : value === 'false' || value === false
        ? false
        : value,
  )
  @IsBoolean()
  includeInactive?: boolean;

    @ApiPropertyOptional({
    enum: ['all', 'active', 'inactive'],
    example: 'active',
    default: 'all',
    description:
      'Filter amenities by status. Inactive amenities are only accessible to admin and superAdmin when includeInactive=true.',
  })
  @IsOptional()
  @IsIn(['all', 'active', 'inactive'])
  status?: 'all' | 'active' | 'inactive';
}