import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

import { ToNullableString } from '../../../common/transforms/form-data.transforms.js';
import { EnquiryStatus } from '../../../generated/prisma/enums.js';

/** Statuses an agent can set ("new" is only the starting state). */
export const AGENT_SETTABLE_STATUSES = [EnquiryStatus.in_progress, EnquiryStatus.closed] as const;

/** The agent working on an enquiry: change its status, reply, or both. */
export class UpdateEnquiryDto {
  @ApiPropertyOptional({ enum: AGENT_SETTABLE_STATUSES })
  @IsOptional()
  @IsIn(AGENT_SETTABLE_STATUSES)
  status?: (typeof AGENT_SETTABLE_STATUSES)[number];

  @ApiPropertyOptional({
    example: 'Yes, it is available. I have booked your visit for Saturday 11 am.',
    maxLength: 1000,
    description: 'Shown to the user. Replying to a new enquiry moves it to in_progress.',
  })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reply?: string | null;
}
