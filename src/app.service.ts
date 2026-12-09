
import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service.js';
import { AppHealthResponseDto } from './common/dto/app-health.dto.js';

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  async getAppHealth():Promise<AppHealthResponseDto> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;

      return {
        status: 'ok',
        database: 'Connected',
        message: 'Prisma connected with database',
      };
    } catch {
      return {
        status: 'error',
        database: 'Not Connected',
        message: 'Unable to connect to database',
      };
    }
  }
}
