import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { RolesGuard } from '../../common/guard/roles.guard.js';
import { UserRole } from '../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { DashboardService } from './dashboard.service.js';
import { AgentDashboardDto, DashboardDto, DashboardQueryDto } from './dto/dashboard.dto.js';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @Roles(UserRole.admin, UserRole.superAdmin)
  @ApiOperation({
    summary: 'Platform overview for the admin home screen',
    description: 'Totals, listings by status, a daily trend and the latest activity. Days are India time.',
  })
  @ApiResponse({ status: 200, type: DashboardDto })
  overview(@Query() query: DashboardQueryDto): Promise<DashboardDto> {
    return this.dashboardService.overview(query.days ?? 7);
  }

  @Get('agent')
  @Roles(UserRole.agent)
  @ApiOperation({
    summary: "The agent's home screen",
    description: 'My listings, enquiries, buyers and saves, plus the enquiries waiting longest for a reply.',
  })
  @ApiResponse({ status: 200, type: AgentDashboardDto })
  agent(@GetUser() user: AuthenticatedUser): Promise<AgentDashboardDto> {
    return this.dashboardService.agentOverview(user.id);
  }
}
