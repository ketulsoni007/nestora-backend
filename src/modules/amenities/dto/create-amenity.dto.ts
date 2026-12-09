import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Sent as multipart/form-data. The image file itself is NOT part of this DTO:
 * it is received separately (FileInterceptor) and the service uploads it and
 * stores the generated URL in `imageUrl`.
 */
export class CreateAmenityDto {
  @ApiProperty({
    example: 'Swimming Pool',
    description: 'The name of the amenity (must be unique)',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Whether the amenity is active',
    default: true,
  })
  @IsOptional()
  // multipart sends "true"/"false" as strings
  @Transform(({ value }) =>
    value === 'true' || value === true
      ? true
      : value === 'false' || value === false
        ? false
        : value,
  )
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    example: 1,
    description: 'Display order of the amenity (lower comes first)',
    default: 0,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}