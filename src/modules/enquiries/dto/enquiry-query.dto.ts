import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';
import { EnquiryStatus } from '../../../generated/prisma/enums.js';

/** "My enquiries" (the user who sent them). */
export class MyEnquiriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EnquiryStatus })
  @IsOptional()
  @IsEnum(EnquiryStatus)
  status?: EnquiryStatus;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only enquiries about this listing (e.g. to show "Enquiry sent" on its page)',
  })
  @IsOptional()
  @IsUUID()
  propertyId?: string;
}

/** The inbox: an agent's received enquiries, or every enquiry for admins. */
export class ReceivedEnquiriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EnquiryStatus })
  @IsOptional()
  @IsEnum(EnquiryStatus)
  status?: EnquiryStatus;

  @ApiPropertyOptional({
    example: 'amisha',
    description: "Matches the sender's name, email or phone, or the listing title / NST code",
  })
  @IsOptional()
  @ToTrimmedString()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only enquiries about this listing' })
  @IsOptional()
  @IsUUID()
  propertyId?: string;
}
