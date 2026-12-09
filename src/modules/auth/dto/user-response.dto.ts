import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../../generated/prisma/enums.js';

export class UserResponseDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Unique user ID',
  })
  id: string;

  @ApiProperty({
    example: 'user@example.com',
    description: 'User email address',
  })
  email: string;

  @ApiProperty({
    example: 'Ketul Soni',
    description: 'Full name of the user',
  })
  fullName: string;

  @ApiProperty({
    example: '+919876543210',
    description: 'User phone number',
  })
  phone: string;

  @ApiProperty({
    example: 'https://your-project.supabase.co/storage/v1/object/public/profile-pictures/avatar.png',
    description: 'Profile image URL',
    nullable: true,
  })
  avatarUrl: string | null;

  @ApiProperty({
    example: 'ABC Real Estate',
    description: 'Agency name; applicable to agents',
    nullable: true,
  })
  agencyName: string | null;

  @ApiProperty({
    enum: UserRole,
    example: UserRole.agent,
    description: 'User role',
  })
  role: UserRole;
}