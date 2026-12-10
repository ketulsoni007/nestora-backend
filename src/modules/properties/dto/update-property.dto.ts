import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import { ToNumber, ToStringArray, ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';
import { MAX_PROPERTY_IMAGES } from '../properties.constants.js';
import { CreatePropertyDto } from './create-property.dto.js';

/**
 * Multipart PATCH. Send only what changes. For optional fields, "" clears
 * the value. New `images` files are appended after the kept ones (max 5 in
 * total). `amenityIds`, when sent, replaces the whole set ("" = none).
 *
 * `agentId` can be changed by admins only (reassign to another agent).
 */
export class UpdatePropertyDto extends PartialType(OmitType(CreatePropertyDto, ['coverIndex'] as const)) {
  @ApiPropertyOptional({
    type: [String],
    description: 'Ids of existing images to delete.',
  })
  @IsOptional()
  @ToStringArray()
  @IsArray()
  @ArrayMaxSize(MAX_PROPERTY_IMAGES)
  @IsUUID('all', { each: true })
  removeImageIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Order of the kept images, as their ids (first = shown first). Images not listed keep their relative order after these. New uploads go last.',
  })
  @IsOptional()
  @ToStringArray()
  @IsArray()
  @ArrayMaxSize(MAX_PROPERTY_IMAGES)
  @IsUUID('all', { each: true })
  imageOrder?: string[];

  @ApiPropertyOptional({ description: 'Make this existing image the cover.' })
  @IsOptional()
  @ToTrimmedString()
  @IsUUID()
  coverImageId?: string;

  @ApiPropertyOptional({
    example: 0,
    description: 'Make the uploaded image at this index the cover (wins over coverImageId).',
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @Max(MAX_PROPERTY_IMAGES - 1)
  coverNewIndex?: number;
}
