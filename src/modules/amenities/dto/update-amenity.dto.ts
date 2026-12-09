import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateAmenityDto } from './create-amenity.dto.js';

export class UpdateAmenityDto extends PartialType(CreateAmenityDto) {
  @ApiPropertyOptional({
    example: false,
    description:
      'Set to true to remove the current image (ignored if a new image file is sent)',
    default: false,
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
  removeImage?: boolean;
}