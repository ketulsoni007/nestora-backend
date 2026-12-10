import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

import { ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';
import { ListingStatus } from '../../../generated/prisma/enums.js';

export class ReviewPropertyDto {
  @ApiProperty({ enum: ['approve', 'reject'], example: 'approve' })
  @IsIn(['approve', 'reject'])
  action: 'approve' | 'reject';

  @ApiPropertyOptional({
    example: 'Please add photos of the kitchen and the RERA number.',
    description: 'Required when rejecting; shown to the agent.',
    maxLength: 500,
  })
  @ValidateIf((dto: ReviewPropertyDto) => dto.action === 'reject')
  @ToTrimmedString()
  @IsString()
  @IsNotEmpty({ message: 'reason is required when rejecting' })
  @MaxLength(500)
  reason?: string;
}

/** Status changes that don't need a review. */
export const MANUAL_STATUSES = [
  ListingStatus.active,
  ListingStatus.inactive,
  ListingStatus.sold,
  ListingStatus.rented,
] as const;
export type ManualStatus = (typeof MANUAL_STATUSES)[number];

export class UpdatePropertyStatusDto {
  @ApiProperty({
    enum: MANUAL_STATUSES,
    description:
      'inactive = hide the listing; active = show it again (agents: only if it was approved before); sold (sale) / rented (rent).',
  })
  @IsIn(MANUAL_STATUSES)
  status: ManualStatus;
}
