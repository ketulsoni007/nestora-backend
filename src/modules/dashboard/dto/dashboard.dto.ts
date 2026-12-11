import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';

import { ListingStatus } from '../../../generated/prisma/enums.js';

export const DASHBOARD_RANGES = [7, 30] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export class DashboardQueryDto {
  @ApiPropertyOptional({ enum: DASHBOARD_RANGES, default: 7, description: 'Days in the trend and in "recent"' })
  @IsOptional()
  @Type(() => Number)
  @IsIn(DASHBOARD_RANGES)
  days?: DashboardRange;
}

export class CountWithRecentDto {
  @ApiProperty() total: number;
  @ApiProperty({ description: 'Created in the selected range' }) recent: number;
}

export class AgentTotalsDto extends CountWithRecentDto {
  @ApiProperty({ description: 'Waiting for approval' }) pending: number;
}

export class ListingTotalsDto extends CountWithRecentDto {
  @ApiProperty() live: number;
  @ApiProperty() pendingReview: number;
}

export class EnquiryTotalsDto extends CountWithRecentDto {
  @ApiProperty({ description: 'new + in progress' }) open: number;
  @ApiProperty({ description: 'Not answered yet' }) new: number;
}

export class DashboardTotalsDto {
  @ApiProperty({ type: CountWithRecentDto }) buyers: CountWithRecentDto;
  @ApiProperty({ type: AgentTotalsDto }) agents: AgentTotalsDto;
  @ApiProperty({ type: ListingTotalsDto }) listings: ListingTotalsDto;
  @ApiProperty({ type: EnquiryTotalsDto }) enquiries: EnquiryTotalsDto;
}

export class StatusCountDto {
  @ApiProperty({ enum: ListingStatus }) status: ListingStatus;
  @ApiProperty() count: number;
}

export class DashboardTrendDto {
  @ApiProperty({ type: [String], description: 'YYYY-MM-DD, India time, oldest first' }) days: string[];
  @ApiProperty({ type: [Number] }) listings: number[];
  @ApiProperty({ type: [Number] }) enquiries: number[];
  @ApiProperty({ type: [Number], description: 'New buyers and agents' }) signups: number[];
}

export const ACTIVITY_TYPES = ['buyer_joined', 'agent_joined', 'listing_created', 'enquiry_sent'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export class ActivityItemDto {
  @ApiProperty({ description: 'Unique in the list' }) key: string;
  @ApiProperty({ enum: ACTIVITY_TYPES }) type: ActivityType;
  @ApiProperty() at: Date;
  @ApiProperty({ description: 'Who did it' }) actorName: string;
  @ApiProperty({ nullable: true, type: String }) actorAvatarUrl: string | null;
  @ApiProperty({ description: 'User id (joined), property id (listing) or enquiry id (enquiry)' })
  targetId: string;
  @ApiProperty({ nullable: true, type: String, description: 'Listing title, when there is one' })
  title: string | null;
  @ApiProperty({ nullable: true, enum: ListingStatus, description: 'listing_created only' })
  listingStatus: ListingStatus | null;
}

export class DashboardDto {
  @ApiProperty({ enum: DASHBOARD_RANGES }) days: DashboardRange;
  @ApiProperty({ type: DashboardTotalsDto }) totals: DashboardTotalsDto;
  @ApiProperty({ type: [StatusCountDto], description: 'Every status, in a fixed order' })
  listingsByStatus: StatusCountDto[];
  @ApiProperty({ type: DashboardTrendDto }) trend: DashboardTrendDto;
  @ApiProperty({ type: [ActivityItemDto] }) activity: ActivityItemDto[];
}

// ---------------------------------------------------------------------------
// Agent home

export class AgentListingTotalsDto {
  @ApiProperty() total: number;
  @ApiProperty() live: number;
  @ApiProperty() pendingReview: number;
  @ApiProperty({ description: 'Sent back by an admin; needs changes' }) rejected: number;
  @ApiProperty() draft: number;
  @ApiProperty({ description: 'Created in the last 7 days' }) thisWeek: number;
}

export class AgentEnquiryTotalsDto {
  @ApiProperty({ description: 'Not answered yet' }) new: number;
  @ApiProperty({ description: 'new + in progress' }) open: number;
  @ApiProperty({ description: 'Received in the last 7 days' }) thisWeek: number;
}

export class AgentClientTotalsDto {
  @ApiProperty({ description: 'Buyers with an open enquiry' }) active: number;
  @ApiProperty({ description: 'Buyers who enquired in the last 7 days' }) thisWeek: number;
}

export class AgentSaveTotalsDto {
  @ApiProperty({ description: 'Times buyers saved one of my live listings' }) total: number;
  @ApiProperty({ description: 'Saved in the last 7 days' }) thisWeek: number;
}

export class WaitingEnquiryDto {
  @ApiProperty() id: string;
  @ApiProperty() buyerName: string;
  @ApiProperty({ nullable: true, type: String }) buyerAvatarUrl: string | null;
  @ApiProperty() propertyTitle: string;
  @ApiProperty() createdAt: Date;
}

export class AgentDashboardDto {
  @ApiProperty({ type: AgentListingTotalsDto }) listings: AgentListingTotalsDto;
  @ApiProperty({ type: AgentEnquiryTotalsDto }) enquiries: AgentEnquiryTotalsDto;
  @ApiProperty({ type: AgentClientTotalsDto }) clients: AgentClientTotalsDto;
  @ApiProperty({ type: AgentSaveTotalsDto }) saves: AgentSaveTotalsDto;
  @ApiProperty({ type: [WaitingEnquiryDto], description: 'Unanswered enquiries, waiting longest first' })
  waiting: WaitingEnquiryDto[];
}
