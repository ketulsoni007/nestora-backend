import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import {
  ToBoolean,
  ToNullableNumber,
  ToNullableString,
  ToNumber,
  ToStringArray,
  ToTrimmedString,
} from '../../../common/transforms/form-data.transforms.js';
import {
  AreaUnit,
  ContactMethod,
  Facing,
  FurnishingStatus,
  ListingVisibility,
  OwnerType,
  PossessionStatus,
  PreferredTenants,
  PropertyPurpose,
  PropertyType,
  RentPeriod,
  VisitAvailability,
} from '../../../generated/prisma/enums.js';
import { INDIAN_STATES, MAX_PROPERTY_IMAGES } from '../properties.constants.js';

const MAX_PRICE = 1_000_000_000_000; // ₹1 lakh crore; matches Decimal(14, 2)

/**
 * Sent as multipart/form-data together with up to 5 `images` files.
 * Every value arrives as a string; the To* transforms parse them.
 * Optional fields accept "" (treated as empty).
 */
export class CreatePropertyDto {
  // ---- Step 1: basics -----------------------------------------------------

  @ApiProperty({ example: '3 BHK Apartment in Prahlad Nagar', minLength: 3, maxLength: 200 })
  @ToTrimmedString()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Spacious corner flat with a garden view.', maxLength: 5000 })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ enum: PropertyPurpose, example: PropertyPurpose.sale })
  @IsEnum(PropertyPurpose)
  purpose: PropertyPurpose;

  @ApiProperty({ enum: PropertyType, example: PropertyType.apartment })
  @IsEnum(PropertyType)
  propertyType: PropertyType;

  @ApiProperty({
    example: 15000000,
    description: 'Full amount in rupees. For rent: the rent per rentPeriod.',
  })
  @ToNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(MAX_PRICE)
  price: number;

  @ApiPropertyOptional({
    enum: RentPeriod,
    description: 'Rent only (defaults to monthly). Ignored for sale.',
  })
  @IsOptional()
  @ToNullableString()
  @IsEnum(RentPeriod)
  rentPeriod?: RentPeriod | null;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  priceNegotiable?: boolean;

  // ---- Step 2: specifications ---------------------------------------------

  @ApiPropertyOptional({ example: 3, minimum: 0, maximum: 50 })
  @IsOptional()
  @ToNullableNumber()
  @IsInt()
  @Min(0)
  @Max(50)
  bedrooms?: number | null;

  @ApiPropertyOptional({ example: 2, minimum: 0, maximum: 50 })
  @IsOptional()
  @ToNullableNumber()
  @IsInt()
  @Min(0)
  @Max(50)
  bathrooms?: number | null;

  @ApiPropertyOptional({ example: 1, minimum: 0, maximum: 20 })
  @IsOptional()
  @ToNullableNumber()
  @IsInt()
  @Min(0)
  @Max(20)
  balconies?: number | null;

  @ApiPropertyOptional({ example: 1250 })
  @IsOptional()
  @ToNullableNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(9_999_999_999)
  carpetArea?: number | null;

  @ApiPropertyOptional({ example: 1500 })
  @IsOptional()
  @ToNullableNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(9_999_999_999)
  builtUpArea?: number | null;

  @ApiPropertyOptional({ enum: AreaUnit, default: AreaUnit.sq_ft })
  @IsOptional()
  @ToTrimmedString()
  @IsEnum(AreaUnit)
  areaUnit?: AreaUnit;

  @ApiPropertyOptional({ example: 7, description: '0 = ground, negative = basement' })
  @IsOptional()
  @ToNullableNumber()
  @IsInt()
  @Min(-5)
  @Max(200)
  floorNumber?: number | null;

  @ApiPropertyOptional({ example: 12, minimum: 1, maximum: 200 })
  @IsOptional()
  @ToNullableNumber()
  @IsInt()
  @Min(1)
  @Max(200)
  totalFloors?: number | null;

  @ApiPropertyOptional({ example: 4, minimum: 0, maximum: 200 })
  @IsOptional()
  @ToNullableNumber()
  @IsInt()
  @Min(0)
  @Max(200)
  propertyAgeYears?: number | null;

  @ApiPropertyOptional({ example: 1, default: 0, minimum: 0, maximum: 50 })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @Max(50)
  parkingSpaces?: number;

  @ApiPropertyOptional({ enum: FurnishingStatus })
  @IsOptional()
  @ToNullableString()
  @IsEnum(FurnishingStatus)
  furnishing?: FurnishingStatus | null;

  @ApiPropertyOptional({ enum: Facing })
  @IsOptional()
  @ToNullableString()
  @IsEnum(Facing)
  facing?: Facing | null;

  @ApiPropertyOptional({ enum: PossessionStatus })
  @IsOptional()
  @ToNullableString()
  @IsEnum(PossessionStatus)
  possessionStatus?: PossessionStatus | null;

  // ---- Rent only (ignored for sale, except maintenance) --------------------

  @ApiPropertyOptional({ example: 100000, description: 'Rent only' })
  @IsOptional()
  @ToNullableNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(MAX_PRICE)
  securityDeposit?: number | null;

  @ApiPropertyOptional({ example: 3000, description: 'Monthly society maintenance' })
  @IsOptional()
  @ToNullableNumber()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  maintenanceCharges?: number | null;

  @ApiPropertyOptional({ example: '2027-01-01', description: 'YYYY-MM-DD' })
  @IsOptional()
  @ToNullableString()
  @IsISO8601({ strict: true })
  availableFrom?: string | null;

  @ApiPropertyOptional({ enum: PreferredTenants, description: 'Rent only' })
  @IsOptional()
  @ToNullableString()
  @IsEnum(PreferredTenants)
  preferredTenants?: PreferredTenants | null;

  // ---- Legal ----------------------------------------------------------------

  @ApiPropertyOptional({ example: 'PR/GJ/AHMEDABAD/AUDA/RAA01234/010125', maxLength: 50 })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MaxLength(50)
  reraNumber?: string | null;

  // ---- Step 4: address (typed in, no maps) --------------------------------

  @ApiProperty({ example: 'B-402, Shivalik Heights', maxLength: 200 })
  @ToTrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1: string;

  @ApiPropertyOptional({ example: 'Near Prahlad Nagar Garden', maxLength: 200 })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MaxLength(200)
  addressLine2?: string | null;

  @ApiProperty({ example: 'Prahlad Nagar', maxLength: 120 })
  @ToTrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  locality: string;

  @ApiProperty({ example: 'Ahmedabad', maxLength: 100 })
  @ToTrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string;

  @ApiProperty({ example: 'Gujarat', enum: INDIAN_STATES })
  @ToTrimmedString()
  @IsIn(INDIAN_STATES, { message: 'state must be an Indian state or union territory' })
  state: string;

  @ApiProperty({ example: '380015', description: '6 digit PIN code' })
  @ToTrimmedString()
  @Matches(/^[1-9]\d{5}$/, { message: 'pinCode must be a valid 6 digit PIN code' })
  pinCode: string;

  @ApiPropertyOptional({ example: 'Opposite Vodafone House', maxLength: 150 })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MaxLength(150)
  landmark?: string | null;

  // ---- Step 5: contact ------------------------------------------------------

  @ApiPropertyOptional({ enum: OwnerType, default: OwnerType.owner })
  @IsOptional()
  @ToTrimmedString()
  @IsEnum(OwnerType)
  ownerType?: OwnerType;

  @ApiPropertyOptional({ example: 'Ramesh Patel', maxLength: 150 })
  @IsOptional()
  @ToNullableString()
  @IsString()
  @MaxLength(150)
  contactName?: string | null;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @ToNullableString()
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'contactPhone must be a valid phone number' })
  contactPhone?: string | null;

  @ApiPropertyOptional({ example: 'owner@example.com' })
  @IsOptional()
  @ToNullableString()
  @IsEmail()
  @MaxLength(255)
  contactEmail?: string | null;

  @ApiPropertyOptional({ enum: VisitAvailability })
  @IsOptional()
  @ToNullableString()
  @IsEnum(VisitAvailability)
  visitAvailability?: VisitAvailability | null;

  @ApiPropertyOptional({ enum: ContactMethod })
  @IsOptional()
  @ToNullableString()
  @IsEnum(ContactMethod)
  preferredContactMethod?: ContactMethod | null;

  // ---- Step 6: publishing -------------------------------------------------

  @ApiPropertyOptional({ enum: ListingVisibility, default: ListingVisibility.public })
  @IsOptional()
  @ToTrimmedString()
  @IsEnum(ListingVisibility)
  visibility?: ListingVisibility;

  @ApiPropertyOptional({
    example: true,
    default: false,
    description:
      'Admin: true = goes live now, false = saved as draft. Agent: true = sent for review, false = draft.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  publish?: boolean;

  @ApiPropertyOptional({
    description: 'Admin only, required for admins: the agent this listing belongs to. Ignored for agents.',
    example: '3f8a1c2e-7b4d-4e19-9a6f-2d5c8e1b7a90',
  })
  @IsOptional()
  @ToTrimmedString()
  @IsUUID()
  agentId?: string;

  // ---- Step 3: amenities and images ---------------------------------------

  @ApiPropertyOptional({
    type: [String],
    description: 'Amenity ids. Repeat the field, or send a JSON array.',
  })
  @IsOptional()
  @ToStringArray()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  amenityIds?: string[];

  @ApiPropertyOptional({
    example: 0,
    default: 0,
    description: 'Index (in the uploaded images) of the cover image.',
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @Max(MAX_PROPERTY_IMAGES - 1)
  coverIndex?: number;
}
