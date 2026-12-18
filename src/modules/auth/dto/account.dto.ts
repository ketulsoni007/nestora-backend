import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
    IsBoolean,
    IsNotEmpty,
    IsOptional,
    IsPhoneNumber,
    IsString,
    Matches,
    MaxLength,
    MinLength,
} from 'class-validator';

import {
    ToBoolean,
    ToNullableString,
    ToTrimmedString,
} from '../../../common/transforms/form-data.transforms.js';
import { PASSWORD_PATTERN, PASSWORD_PATTERN_MESSAGE } from './register.dto.js';
import { ToIndianMobile } from '../../../common/transforms/phone.transform.js';

/**
 * Edit my profile (multipart: the photo goes in `profileImage`). Every field
 * is optional; only what is sent changes. Email can't be changed here.
 */
export class UpdateProfileDto {
    @ApiPropertyOptional({ example: 'Ketul Soni', minLength: 2, maxLength: 150 })
    @IsOptional()
    @ToTrimmedString()
    @IsString()
    @MinLength(2, { message: 'Full name must be at least 2 characters long' })
    @MaxLength(150, { message: 'Full name must be at most 150 characters long' })
    fullName?: string;

    @ApiPropertyOptional({ example: '9876543210', description: 'Saved as the 10 digits; +91 is accepted' })
    @IsOptional()
    @ToIndianMobile()
    @IsPhoneNumber('IN', { message: 'Please provide a valid Indian phone number' })
    phone?: string;

    @ApiPropertyOptional({ example: 'ABC Realty', description: 'Agents only' })
    @IsOptional()
    @ToNullableString()
    @IsString()
    @MaxLength(150, { message: 'Agency name must be at most 150 characters long' })
    agencyName?: string | null;

    @ApiPropertyOptional({ description: 'true removes the current photo (ignored when a new one is sent)' })
    @IsOptional()
    @ToBoolean()
    @IsBoolean()
    removeAvatar?: boolean;
}

export class ChangePasswordDto {
    @ApiProperty()
    @IsString()
    @IsNotEmpty({ message: 'Current password is required' })
    currentPassword: string;

    @ApiProperty({ minLength: 8 })
    @IsString()
    @MinLength(8, { message: 'Password must be at least 8 characters long' })
    @Matches(PASSWORD_PATTERN, { message: PASSWORD_PATTERN_MESSAGE })
    newPassword: string;
}

export class DeleteAccountDto {
    @ApiProperty({ description: 'Current password, to confirm' })
    @IsString()
    @IsNotEmpty({ message: 'Password is required' })
    password: string;
}

/** Numbers for the profile screen. Fields that don't apply to the role are 0. */
export class AccountSummaryDto {
    @ApiProperty() memberSince: Date;
    @ApiProperty({ nullable: true, type: Date }) lastLoginAt: Date | null;
    @ApiProperty({ description: 'Buyer: saved listings' }) savedCount: number;
    @ApiProperty({ description: 'Buyer: enquiries sent. Agent: enquiries received.' })
    enquiryCount: number;
    @ApiProperty({ description: 'Of those, still open' }) openEnquiryCount: number;
    @ApiProperty({ description: 'Agent: listings (not deleted)' }) listingCount: number;
    @ApiProperty({ description: 'Agent: live listings' }) activeListingCount: number;
    @ApiProperty({ description: 'Devices signed in, this one included' }) sessionCount: number;
}

export class MessageResponseDto {
    @ApiProperty() message: string;
}
