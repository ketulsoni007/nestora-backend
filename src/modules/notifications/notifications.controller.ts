import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { NotificationQueryDto } from './dto/notification-query.dto.js';
import { NotificationDto, NotificationUnreadDto } from './dto/notification-response.dto.js';
import { NotificationsService } from './notifications.service.js';

/** The signed-in user's own notifications, for every role. */
@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'My notifications, latest first' })
  @ApiPaginatedResponse(NotificationDto)
  async list(
    @Query() query: NotificationQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PaginatedResponseDto<NotificationDto>> {
    return this.notificationsService.list(user.id, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Unread count for the bell badge' })
  @ApiResponse({ status: 200, type: NotificationUnreadDto })
  async unreadCount(@GetUser() user: AuthenticatedUser): Promise<NotificationUnreadDto> {
    return { unread: await this.notificationsService.unreadCount(user.id) };
  }

  @Patch('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark all as read' })
  @ApiResponse({ status: 204 })
  async markAllRead(@GetUser() user: AuthenticatedUser): Promise<void> {
    await this.notificationsService.markAllRead(user.id);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one as read' })
  @ApiResponse({ status: 200, type: NotificationDto })
  async markRead(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<NotificationDto> {
    return this.notificationsService.markRead(id, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove from my list (soft delete)' })
  @ApiResponse({ status: 204 })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.notificationsService.remove(id, user.id);
  }
}
