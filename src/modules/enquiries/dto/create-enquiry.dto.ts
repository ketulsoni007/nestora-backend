import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

import { ToBoolean, ToNullableString, ToTrimmedString } from '../../../common/transforms/form-data.transforms.js';
import { ContactMethod } from '../../../generated/prisma/enums.js';

export class CreateEnquiryDto {
  @ApiProperty({ format: 'uuid', description: 'The listing being asked about' })
  @IsUUID()
  propertyId: string;

  @ApiProperty({
    example: 'Hi, is this flat still available? I would like to visit this weekend.',
    minLength: 10,
    maxLength: 1000,
  })
  @ToTrimmedString()
  @IsString()
  @Length(10, 1000, { message: 'message must be between 10 and 1000 characters' })
  message: string;

  @ApiPropertyOptional({ example: '+919876543210', description: 'Defaults to the phone on the profile' })
  @IsOptional()
  @ToNullableString()
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'contactPhone must be a valid phone number' })
  contactPhone?: string | null;

  @ApiPropertyOptional({ enum: ContactMethod })
  @IsOptional()
  @IsEnum(ContactMethod)
  preferredContactMethod?: ContactMethod;

  @ApiPropertyOptional({
    example: '2026-12-20',
    description: 'Day the user would like to visit (YYYY-MM-DD), today to 90 days ahead',
  })
  @IsOptional()
  @ToNullableString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'visitDate must be a date like 2026-12-20' })
  visitDate?: string | null;

  @ApiPropertyOptional({
    default: true,
    description: 'Let the agent see my phone number and email. Can be turned on later from the chat.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  shareContact?: boolean;
}
