import { ApiProperty } from '@nestjs/swagger';

import { MessagePreviewDto } from './message-response.dto.js';

import {
  ContactMethod,
  EnquiryStatus,
  ListingStatus,
  PropertyPurpose,
  PropertyType,
  RentPeriod,
} from '../../../generated/prisma/enums.js';

export class EnquiryPropertyDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'NST-00042' }) referenceCode: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: PropertyPurpose }) purpose: PropertyPurpose;
  @ApiProperty({ enum: PropertyType }) propertyType: PropertyType;
  @ApiProperty({ example: 12500000 }) price: number;
  @ApiProperty({ enum: RentPeriod, nullable: true }) rentPeriod: RentPeriod | null;
  @ApiProperty() locality: string;
  @ApiProperty() city: string;
  @ApiProperty({ nullable: true, type: String }) coverImageUrl: string | null;
  @ApiProperty({ enum: ListingStatus }) status: ListingStatus;
}

export class EnquiryPersonDto {
  @ApiProperty() id: string;
  @ApiProperty() fullName: string;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: "Buyer: null for the agent until the buyer shares their contact details",
  })
  email: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Same rule as email' })
  phone: string | null;
}

export class EnquiryAgentDto extends EnquiryPersonDto {
  @ApiProperty({ nullable: true, type: String }) agencyName: string | null;
}

export class EnquiryDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: EnquiryStatus }) status: EnquiryStatus;
  @ApiProperty() message: string;
  @ApiProperty({ nullable: true, type: String }) contactPhone: string | null;
  @ApiProperty({ enum: ContactMethod, nullable: true }) preferredContactMethod: ContactMethod | null;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-20' }) visitDate: string | null;
  @ApiProperty({ nullable: true, type: String }) reply: string | null;
  @ApiProperty({ nullable: true, type: Date }) repliedAt: Date | null;
  @ApiProperty({ nullable: true, type: Date }) closedAt: Date | null;
  @ApiProperty({ description: "The buyer lets the agent see their phone and email" })
  phoneShared: boolean;
  @ApiProperty({ description: 'Orders the conversation list' }) lastMessageAt: Date;
  @ApiProperty({ type: MessagePreviewDto, nullable: true }) lastMessage: MessagePreviewDto | null;
  @ApiProperty({ description: 'Messages the viewer has not read (0 for admins)' })
  unreadCount: number;
  @ApiProperty({ nullable: true, type: Date, description: 'For "seen" ticks' })
  buyerLastReadAt: Date | null;
  @ApiProperty({ nullable: true, type: Date }) agentLastReadAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
  @ApiProperty({ type: EnquiryPropertyDto }) property: EnquiryPropertyDto;
  @ApiProperty({ type: EnquiryPersonDto, description: 'Who sent it' }) user: EnquiryPersonDto;
  @ApiProperty({ type: EnquiryAgentDto, description: 'Who it was sent to' }) agent: EnquiryAgentDto;
}
