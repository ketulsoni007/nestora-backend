import { ApiProperty } from '@nestjs/swagger';

export class AppHealthResponseDto {
  @ApiProperty({
    example: 'ok',
    description: 'Overall application health status',
    enum: ['ok', 'error'],
  })
  status: 'ok' | 'error';

  @ApiProperty({
    example: 'Connected',
    description: 'PostgreSQL database connection status',
    enum: ['Connected', 'Not Connected'],
  })
  database: 'Connected' | 'Not Connected';

  @ApiProperty({
    example: 'Prisma connected with database',
    description: 'Health check result message',
  })
  message: string;
}