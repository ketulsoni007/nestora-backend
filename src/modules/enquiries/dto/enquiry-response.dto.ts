import { ApiProperty } from '@nestjs/swagger';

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
  @ApiProperty() email: string;
  @ApiProperty() phone: string;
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
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
  @ApiProperty({ type: EnquiryPropertyDto }) property: EnquiryPropertyDto;
  @ApiProperty({ type: EnquiryPersonDto, description: 'Who sent it' }) user: EnquiryPersonDto;
  @ApiProperty({ type: EnquiryAgentDto, description: 'Who it was sent to' }) agent: EnquiryAgentDto;
}
