import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
    IsEmail,
    IsIn,
    IsNotEmpty,
    IsPhoneNumber,
    IsString,
    Matches,
    MaxLength,
    MinLength,
    ValidateIf,
} from 'class-validator';
import { UserRole } from '../../../generated/prisma/enums.js';
import { normalizeEmail } from '../auth.utils.js';
import { ToIndianMobile } from '../../../common/transforms/phone.transform.js';

/** Roles anyone can sign up as. Admin accounts are never self-registered. */
export const SELF_REGISTER_ROLES = [UserRole.user, UserRole.agent] as const;
export type SelfRegisterRole = (typeof SELF_REGISTER_ROLES)[number];

/** 8+ characters with an upper and lower case letter, a number and a special character. */
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
export const PASSWORD_PATTERN_MESSAGE =
    'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character';

const trim = ({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value;

export class RegisterDto {
    @ApiProperty({
        description: 'User full name',
        example: 'John Doe',
        minLength: 2,
        maxLength: 150,
    })
    @Transform(trim)
    @IsString()
    @IsNotEmpty({ message: 'Full name is required' })
    @MinLength(2, {
        message: 'Full name must be at least 2 characters long',
    })
    @MaxLength(150, {
        message: 'Full name must be at most 150 characters long',
    })
    fullName: string;

    @ApiProperty({
        description: 'User email address',
        example: 'john.doe@example.com',
    })
    @Transform(({ value }) => normalizeEmail(value))
    @IsEmail({}, { message: 'Please provide a valid email address' })
    @IsNotEmpty({ message: 'Email is required' })
    @MaxLength(255, { message: 'Email must be at most 255 characters long' })
    email: string;

    @ApiProperty({
        description: 'Indian mobile number. +91, spaces and dashes are accepted; it is saved as the 10 digits.',
        example: '9876543210',
    })
    @ToIndianMobile()
    @IsString()
    @IsNotEmpty({ message: 'Phone number is required' })
    @IsPhoneNumber('IN', {
        message: 'Please provide a valid Indian phone number',
    })
    phone: string;

    @ApiProperty({
        description: 'User password',
        example: 'StrongP@ssw0rd!',
        minLength: 8,
    })
    @IsString()
    @IsNotEmpty({ message: 'Password is required' })
    @MinLength(8, {
        message: 'Password must be at least 8 characters long',
    })
    @Matches(PASSWORD_PATTERN, { message: PASSWORD_PATTERN_MESSAGE })
    password: string;

    @ApiProperty({
        description: 'User role. Only user or agent can self-register.',
        enum: SELF_REGISTER_ROLES,
        example: UserRole.agent,
    })
    @IsIn(SELF_REGISTER_ROLES, {
        message: 'Role must be agent or user',
    })
    role: SelfRegisterRole;

    @ApiProperty({
        description: 'Agency name for real estate agents',
        example: 'ABC Realty',
        required: false,
    })
    @Transform(trim)
    @ValidateIf((dto) => dto.role === UserRole.agent)
    @IsString()
    @IsNotEmpty({
        message: 'Agency name is required for agents',
    })
    @MaxLength(150, {
        message: 'Agency name must be at most 150 characters long',
    })
    agencyName?: string;
}