import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';

import {
  AreaUnit,
  ContactMethod,
  Facing,
  FurnishingStatus,
  ListingStatus,
  ListingVisibility,
  OwnerType,
  PossessionStatus,
  PreferredTenants,
  PropertyPurpose,
  PropertyType,
  RentPeriod,
  VisitAvailability,
} from '../../../generated/prisma/enums.js';
import { AmenityOptionDto } from '../../amenities/dto/amenity-option.dto.js';

// Money and areas are returned as numbers (Prisma gives Decimal strings).

export class PropertyImageDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'https://…/property-images/<id>/1733.jpg' }) imageUrl: string;
  @ApiProperty() isCover: boolean;
  @ApiProperty({ example: 0 }) sortOrder: number;
}

export class PropertyAgentSummaryDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'Ketan Shah' }) fullName: string;
  @ApiProperty({ nullable: true, type: String }) agencyName: string | null;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
}

export class PropertyAgentDto extends PropertyAgentSummaryDto {
  @ApiProperty() email: string;
  @ApiProperty() phone: string;
}

export class PropertyReviewerDto {
  @ApiProperty() id: string;
  @ApiProperty() fullName: string;
}

/** One card in a list. */
export class PropertyListItemDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'NST-00042' }) referenceCode: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: PropertyPurpose }) purpose: PropertyPurpose;
  @ApiProperty({ enum: PropertyType }) propertyType: PropertyType;
  @ApiProperty({ example: 15000000 }) price: number;
  @ApiProperty({ enum: RentPeriod, nullable: true }) rentPeriod: RentPeriod | null;
  @ApiProperty() priceNegotiable: boolean;
  @ApiProperty({ nullable: true, type: Number }) bedrooms: number | null;
  @ApiProperty({ nullable: true, type: Number }) bathrooms: number | null;
  @ApiProperty({ nullable: true, type: Number }) carpetArea: number | null;
  @ApiProperty({ nullable: true, type: Number }) builtUpArea: number | null;
  @ApiProperty({ enum: AreaUnit }) areaUnit: AreaUnit;
  @ApiProperty({ enum: FurnishingStatus, nullable: true }) furnishing: FurnishingStatus | null;
  @ApiProperty() locality: string;
  @ApiProperty() city: string;
  @ApiProperty() state: string;
  @ApiProperty({ enum: ListingStatus }) status: ListingStatus;
  @ApiProperty({ enum: ListingVisibility }) visibility: ListingVisibility;
  @ApiProperty({ nullable: true, type: String }) coverImageUrl: string | null;
  @ApiProperty({ example: 4 }) imageCount: number;
  @ApiProperty({ description: 'True when the signed-in user saved this listing (always false for other roles)' })
  isSaved: boolean;
  @ApiProperty({ type: PropertyAgentSummaryDto }) agent: PropertyAgentSummaryDto;
  @ApiProperty({ nullable: true, type: String, description: 'Set when status is rejected' })
  rejectionReason: string | null;
  @ApiProperty({ nullable: true, type: Date }) publishedAt: Date | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

/** Full listing. Same as a list item, with the agent's contact details. */
export class PropertyDetailDto extends OmitType(PropertyListItemDto, ['agent'] as const) {
  @ApiProperty({ type: PropertyAgentDto }) agent: PropertyAgentDto;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true, type: Number }) balconies: number | null;
  @ApiProperty({ nullable: true, type: Number }) floorNumber: number | null;
  @ApiProperty({ nullable: true, type: Number }) totalFloors: number | null;
  @ApiProperty({ nullable: true, type: Number }) propertyAgeYears: number | null;
  @ApiProperty() parkingSpaces: number;
  @ApiProperty({ enum: Facing, nullable: true }) facing: Facing | null;
  @ApiProperty({ enum: PossessionStatus, nullable: true })
  possessionStatus: PossessionStatus | null;
  @ApiProperty({ nullable: true, type: Number }) securityDeposit: number | null;
  @ApiProperty({ nullable: true, type: Number }) maintenanceCharges: number | null;
  @ApiProperty({ nullable: true, type: String, example: '2027-01-01' })
  availableFrom: string | null;
  @ApiProperty({ enum: PreferredTenants, nullable: true })
  preferredTenants: PreferredTenants | null;
  @ApiProperty({ nullable: true, type: String }) reraNumber: string | null;
  @ApiProperty() addressLine1: string;
  @ApiProperty({ nullable: true, type: String }) addressLine2: string | null;
  @ApiProperty() pinCode: string;
  @ApiProperty({ nullable: true, type: String }) landmark: string | null;
  @ApiProperty({ enum: OwnerType }) ownerType: OwnerType;
  @ApiProperty({ nullable: true, type: String }) contactName: string | null;
  @ApiProperty({ nullable: true, type: String }) contactPhone: string | null;
  @ApiProperty({ nullable: true, type: String }) contactEmail: string | null;
  @ApiProperty({ enum: VisitAvailability, nullable: true })
  visitAvailability: VisitAvailability | null;
  @ApiProperty({ enum: ContactMethod, nullable: true })
  preferredContactMethod: ContactMethod | null;
  @ApiProperty({ type: [PropertyImageDto] }) images: PropertyImageDto[];
  @ApiProperty({ type: [AmenityOptionDto] }) amenities: AmenityOptionDto[];
  @ApiPropertyOptional({ type: PropertyReviewerDto, nullable: true })
  reviewedBy: PropertyReviewerDto | null;
  @ApiProperty({ nullable: true, type: Date }) reviewedAt: Date | null;
}

/** For the admin's "Agent" dropdown. */
export class CityOptionDto {
  @ApiProperty({ example: 'Ahmedabad' }) city: string;
  @ApiProperty({ example: 24, description: 'Listings in this city you can see' }) count: number;
}

/** Home screen category buttons: listings the caller can see in each. */
export class CategoryCountsDto {
  @ApiProperty() total: number;
  @ApiProperty({ description: 'For sale' }) sale: number;
  @ApiProperty({ description: 'For rent' }) rent: number;
  @ApiProperty() plot: number;
  @ApiProperty() commercial: number;
}

export class AgentOptionDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'Ketan Shah' }) fullName: string;
  @ApiProperty({ nullable: true, type: String }) agencyName: string | null;
  @ApiProperty({ nullable: true, type: String }) avatarUrl: string | null;
}
