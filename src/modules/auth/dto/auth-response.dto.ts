import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../../generated/prisma/enums.js';

export class AuthResponseDto {
    @ApiProperty({
        description: 'Access token for authentication',
        example:
            'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    })
    accessToken: string;

    @ApiProperty({
        description: 'Refresh token for obtaining a new access token',
        example:
            'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    })
    refreshToken: string;

    @ApiProperty({
        description: 'Authenticated user information',
        example: {
            id: 'user-123',
            email: 'john.doe@example.com',
            fullName: 'John Doe',
            phone: '+911232367987',
            avatarUrl: 'https://example.com/avatar.jpg',
            agencyName: 'ABC Realty',
            role: 'user',
        },
    })
    user: {
        id: string;
        email: string;
        fullName: string;
        phone: string;
        avatarUrl: string | null;
        agencyName: string | null;
        role: UserRole;
    };
}