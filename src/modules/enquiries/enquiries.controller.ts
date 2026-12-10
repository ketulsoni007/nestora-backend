import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { RolesGuard } from '../../common/guard/roles.guard.js';
import { UserRole } from '../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { CreateEnquiryDto } from './dto/create-enquiry.dto.js';
import { MyEnquiriesQueryDto, ReceivedEnquiriesQueryDto } from './dto/enquiry-query.dto.js';
import { EnquiryDto } from './dto/enquiry-response.dto.js';
import { UpdateEnquiryDto } from './dto/update-enquiry.dto.js';
import { EnquiriesService } from './enquiries.service.js';

@ApiTags('Enquiries')
@ApiBearerAuth()
@Controller('enquiries')
@UseGuards(JwtAuthGuard, RolesGuard)
export class EnquiriesController {
  constructor(private readonly enquiriesService: EnquiriesService) {}

  // ---- user (buyer / tenant)

  @Post()
  @Roles(UserRole.user)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Send an enquiry about a listing' })
  @ApiResponse({ status: 201, type: EnquiryDto })
  @ApiResponse({ status: 404, description: 'Listing not found or not visible' })
  @ApiResponse({ status: 409, description: 'There is already an open enquiry for this listing' })
  async create(
    @Body() dto: CreateEnquiryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<EnquiryDto> {
    return this.enquiriesService.create(dto, user);
  }

  @Get('mine')
  @Roles(UserRole.user)
  @ApiOperation({ summary: 'My enquiries, newest first' })
  @ApiPaginatedResponse(EnquiryDto)
  async findMine(
    @Query() query: MyEnquiriesQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PaginatedResponseDto<EnquiryDto>> {
    return this.enquiriesService.findMine(query, user);
  }

  @Patch(':id/withdraw')
  @Roles(UserRole.user)
  @ApiOperation({ summary: 'Withdraw my enquiry (closes it)' })
  @ApiResponse({ status: 200, type: EnquiryDto })
  async withdraw(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<EnquiryDto> {
    return this.enquiriesService.withdraw(id, user);
  }

  // ---- agent / admin

  @Get('received')
  @Roles(UserRole.agent, UserRole.admin, UserRole.superAdmin)
  @ApiOperation({
    summary: 'Enquiry inbox',
    description: 'Agents: enquiries about their listings. admin / superAdmin: all enquiries.',
  })
  @ApiPaginatedResponse(EnquiryDto)
  async findReceived(
    @Query() query: ReceivedEnquiriesQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PaginatedResponseDto<EnquiryDto>> {
    return this.enquiriesService.findReceived(query, user);
  }

  @Patch(':id')
  // admin is view-only: it can read the inbox but not answer.
  @Roles(UserRole.agent, UserRole.superAdmin)
  @ApiOperation({
    summary: 'Change status and/or reply',
    description: 'Replying to a new enquiry moves it to in_progress automatically.',
  })
  @ApiResponse({ status: 200, type: EnquiryDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEnquiryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<EnquiryDto> {
    return this.enquiriesService.update(id, dto, user);
  }

  // ---- both

  @Get(':id')
  @ApiOperation({ summary: 'One enquiry (sender, its agent, or admins)' })
  @ApiResponse({ status: 200, type: EnquiryDto })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<EnquiryDto> {
    return this.enquiriesService.findOne(id, user);
  }
}
