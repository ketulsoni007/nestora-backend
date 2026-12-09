import { ApiProperty } from '@nestjs/swagger';

export class AmenityResponseDto {
  @ApiProperty({
    example: '3f8a1c2e-7b4d-4e19-9a6f-2d5c8e1b7a90',
    description: 'The unique identifier of the amenity (UUID)',
  })
  id: string;

  @ApiProperty({
    example: 'Swimming Pool',
    description: 'The name of the amenity',
  })
  name: string;

  @ApiProperty({
    example: 'https://example.com/images/swimming-pool.png',
    description: 'URL of the amenity image',
    nullable: true,
    type: String,
  })
  imageUrl: string | null;

  @ApiProperty({
    example: true,
    description: 'Indicates if the amenity is active',
  })
  isActive: boolean;

  @ApiProperty({
    example: 1,
    description: 'Display order of the amenity (lower comes first)',
  })
  sortOrder: number;

  @ApiProperty({
    example: '2026-10-01T12:34:56.789Z',
    description: 'The date and time when the amenity was created',
  })
  createdAt: Date;

  @ApiProperty({
    example: '2026-10-01T12:50:24.789Z',
    description: 'The date and time when the amenity was last updated',
  })
  updatedAt: Date;
}