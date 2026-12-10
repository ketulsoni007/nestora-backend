import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { EnquiryStatus, UserRole, UserStatus } from '../../../generated/prisma/enums.js';

export class UserCountsDto {
  @ApiProperty({ example: 4, description: 'Listings saved (buyers)' })
  saved: number;

  @ApiProperty({ example: 2, description: 'Enquiries sent (buyers) or received (agents)' })
  enquiries: number;

  @ApiProperty({ example: 12, description: 'Listings owned, not deleted (agents)' })
  listings: number;
}

export class ManagedUserDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: UserRole }) role: UserRole;
  @ApiProperty() fullName: string;
  @ApiProperty() email: string;
  @ApiProperty() phone: string;
  @ApiPropertyOptional({ nullable: true }) avatarUrl: string | null;
  @ApiPropertyOptional({ nullable: true }) agencyName: string | null;
  @ApiProperty({ enum: UserStatus }) status: UserStatus;
  @ApiPropertyOptional({ nullable: true }) blockedReason: string | null;
  @ApiPropertyOptional({ nullable: true }) lastLoginAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: UserCountsDto }) counts: UserCountsDto;
}

export class UserEnquirySummaryDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: EnquiryStatus }) status: EnquiryStatus;
  @ApiProperty() createdAt: Date;
  @ApiProperty() propertyId: string;
  @ApiProperty({ example: 'NST-000123' }) referenceCode: string;
  @ApiProperty() propertyTitle: string;
}

export class ManagedUserDetailDto extends ManagedUserDto {
  @ApiProperty({ type: [UserEnquirySummaryDto], description: 'Latest 5 enquiries sent or received' })
  recentEnquiries: UserEnquirySummaryDto[];
}

export class UserStatsDto {
  @ApiProperty() total: number;
  @ApiProperty() active: number;
  @ApiProperty() blocked: number;
  @ApiProperty() pending: number;
  @ApiProperty() inactive: number;
}
