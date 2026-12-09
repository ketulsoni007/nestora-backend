import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { AppHealthResponseDto } from './common/dto/app-health.dto.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  getHello(): Promise<AppHealthResponseDto> {
    return this.appService.getAppHealth();
  }
}
