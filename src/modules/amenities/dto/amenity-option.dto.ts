import { ApiProperty } from '@nestjs/swagger';

export class AmenityOptionDto {
  @ApiProperty({
    example: '3f8a1c2e-7b4d-4e19-9a6f-2d5c8e1b7a90',
    description: 'The unique identifier of the amenity (UUID)',
  })
  id: string;

  @ApiProperty({
    example: 'Swimming Pool',
    description: 'The name of the amenity, used as the dropdown label',
  })
  name: string;

  @ApiProperty({
    example: 'https://example.com/images/swimming-pool.png',
    description: 'URL of the amenity image (can be used as an icon in the dropdown)',
    nullable: true,
    type: String,
  })
  imageUrl: string | null;
}