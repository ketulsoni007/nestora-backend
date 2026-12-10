import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { RolesGuard } from '../../common/guard/roles.guard.js';
import { UserRole } from '../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import { UserQueryDto, UserRoleQueryDto } from './dto/user-query.dto.js';
import { ManagedUserDetailDto, ManagedUserDto, UserStatsDto } from './dto/user-response.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users (admin)')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(UserRole.admin, UserRole.superAdmin)
  @ApiOperation({ summary: 'Buyers or agents, with search, status filter and sort' })
  @ApiPaginatedResponse(ManagedUserDto)
  async findAll(@Query() query: UserQueryDto): Promise<PaginatedResponseDto<ManagedUserDto>> {
    return this.usersService.findAll(query);
  }

  // Declared before ":id" so "stats" is not read as an id.
  @Get('stats')
  @Roles(UserRole.admin, UserRole.superAdmin)
  @ApiOperation({ summary: 'How many buyers or agents per status' })
  @ApiResponse({ status: 200, type: UserStatsDto })
  async stats(@Query() query: UserRoleQueryDto): Promise<UserStatsDto> {
    return this.usersService.stats(query.role);
  }

  @Get(':id')
  @Roles(UserRole.admin, UserRole.superAdmin)
  @ApiOperation({ summary: 'One buyer or agent with counts and latest enquiries' })
  @ApiResponse({ status: 200, type: ManagedUserDetailDto })
  @ApiResponse({ status: 404, description: 'Not found, deleted, or an admin account' })
  async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<ManagedUserDetailDto> {
    return this.usersService.findOne(id);
  }

  @Patch(':id/status')
  @Roles(UserRole.superAdmin)
  @ApiOperation({ summary: 'Block (with reason), unblock / approve, or deactivate; signs the user out' })
  @ApiResponse({ status: 200, type: ManagedUserDetailDto })
  @ApiResponse({ status: 400, description: 'Blocking without a reason' })
  @ApiResponse({ status: 403, description: 'Changing your own account' })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<ManagedUserDetailDto> {
    return this.usersService.updateStatus(id, dto, user);
  }
}
