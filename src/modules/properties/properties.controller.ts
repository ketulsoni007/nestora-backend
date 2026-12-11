import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { ImagesUpload } from '../../common/decorators/images-upload.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginatedResponseDto, PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { RolesGuard } from '../../common/guard/roles.guard.js';
import { UserRole } from '../../generated/prisma/enums.js';
import type { AuthenticatedUser } from '../auth/auth.utils.js';
import { AgentOptionsQueryDto } from './dto/agent-options-query.dto.js';
import { CreatePropertyDto } from './dto/create-property.dto.js';
import {
  AgentOptionDto,
  CategoryCountsDto,
  CityOptionDto,
  PropertyDetailDto,
  PropertyListItemDto,
} from './dto/property-response.dto.js';
import { PropertyQueryDto } from './dto/property-query.dto.js';
import { ReviewPropertyDto, UpdatePropertyStatusDto } from './dto/review-property.dto.js';
import { UpdatePropertyDto } from './dto/update-property.dto.js';
import { MAX_PROPERTY_IMAGES } from './properties.constants.js';
import { PropertiesService } from './properties.service.js';
import { SavedPropertiesService } from './saved-properties.service.js';

// admin is a view-only demo role: it can read everything but change nothing.
// superAdmin manages every listing; agents manage their own.
const MANAGERS = [UserRole.superAdmin, UserRole.agent] as const;
const SUPER_ADMIN = [UserRole.superAdmin] as const;

@ApiTags('Properties')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('properties')
export class PropertiesController {
  constructor(
    private readonly propertiesService: PropertiesService,
    private readonly savedPropertiesService: SavedPropertiesService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(...MANAGERS)
  @ImagesUpload({ maxCount: MAX_PROPERTY_IMAGES, dto: CreatePropertyDto })
  @ApiOperation({
    summary: 'Create a property',
    description: `Multipart form with up to ${MAX_PROPERTY_IMAGES} "images". superAdmin must send agentId (the listing's agent); publish=true makes it live. Agents own what they create; publish=true sends it for review.`,
  })
  @ApiResponse({ status: 201, type: PropertyDetailDto })
  @ApiResponse({ status: 400, description: 'Invalid data, images, agent or amenities' })
  @ApiResponse({ status: 403, description: 'Users cannot create listings' })
  async create(
    @Body() dto: CreatePropertyDto,
    @UploadedFiles() images: Express.Multer.File[] = [],
    @GetUser() user: AuthenticatedUser,
  ): Promise<PropertyDetailDto> {
    return this.propertiesService.create(dto, images, user);
  }

  @Get()
  @ApiOperation({
    summary: 'List properties (paginated, filterable)',
    description:
      'admin / superAdmin: every listing (admin is read-only). Agents: their own listings. Users: active public listings only.',
  })
  @ApiPaginatedResponse(PropertyListItemDto, 'Paginated list of properties')
  async findAll(
    @Query() query: PropertyQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PaginatedResponseDto<PropertyListItemDto>> {
    return this.propertiesService.findAll(query, user);
  }

  // Declared before ":id" so "saved" is not read as an id.
  @Get('saved')
  @Roles(UserRole.user)
  @ApiOperation({
    summary: 'My saved listings (the heart), newest saved first',
    description: 'Listings that are no longer active and public are left out.',
  })
  @ApiPaginatedResponse(PropertyListItemDto)
  async findSaved(
    @Query() query: PaginationQueryDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PaginatedResponseDto<PropertyListItemDto>> {
    return this.savedPropertiesService.findMine(user.id, query);
  }

  @Get('cities')
  @ApiOperation({ summary: 'Cities with listings the caller can see, with counts (filter chips)' })
  @ApiResponse({ status: 200, type: [CityOptionDto] })
  async findCities(@GetUser() user: AuthenticatedUser): Promise<CityOptionDto[]> {
    return this.propertiesService.findCities(user);
  }

  @Get('categories')
  @ApiOperation({ summary: 'How many listings the caller can see per home-screen category' })
  @ApiResponse({ status: 200, type: CategoryCountsDto })
  async categoryCounts(@GetUser() user: AuthenticatedUser): Promise<CategoryCountsDto> {
    return this.propertiesService.categoryCounts(user);
  }

  @Get('agent-options')
  @Roles(UserRole.admin, UserRole.superAdmin)
  @ApiOperation({
    summary: 'Agents for the form\'s agent picker and the list filter, searched server-side (max 50)',
  })
  @ApiResponse({ status: 200, type: [AgentOptionDto] })
  async findAgentOptions(@Query() query: AgentOptionsQueryDto): Promise<AgentOptionDto[]> {
    return this.propertiesService.findAgentOptions(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a property with images, amenities and agent' })
  @ApiResponse({ status: 200, type: PropertyDetailDto })
  @ApiResponse({ status: 404, description: 'Not found, or not visible to you' })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PropertyDetailDto> {
    return this.propertiesService.findOne(id, user);
  }

  @Patch(':id')
  @Roles(...MANAGERS)
  @ImagesUpload({ maxCount: MAX_PROPERTY_IMAGES, dto: UpdatePropertyDto })
  @ApiOperation({
    summary: 'Update a property',
    description:
      'Send only what changes. New "images" are added, removeImageIds deletes, imageOrder / coverImageId / coverNewIndex arrange them. When an agent changes a listing an admin has already seen, it goes back to review.',
  })
  @ApiResponse({ status: 200, type: PropertyDetailDto })
  @ApiResponse({ status: 400, description: 'Invalid data or too many images' })
  @ApiResponse({ status: 403, description: 'Not your listing' })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePropertyDto,
    @UploadedFiles() images: Express.Multer.File[] = [],
    @GetUser() user: AuthenticatedUser,
  ): Promise<PropertyDetailDto> {
    return this.propertiesService.update(id, dto, images, user);
  }

  @Patch(':id/review')
  @Roles(...SUPER_ADMIN)
  @ApiOperation({ summary: 'Approve or reject a listing waiting for review' })
  @ApiResponse({ status: 200, type: PropertyDetailDto })
  @ApiResponse({ status: 409, description: 'The listing is not waiting for review' })
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewPropertyDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PropertyDetailDto> {
    return this.propertiesService.review(id, dto, user);
  }

  @Patch(':id/status')
  @Roles(...MANAGERS)
  @ApiOperation({
    summary: 'Hide, show again, or mark as sold / rented',
    description: 'No review needed. Only for listings that were published.',
  })
  @ApiResponse({ status: 200, type: PropertyDetailDto })
  @ApiResponse({ status: 409, description: 'The listing was never published' })
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePropertyStatusDto,
    @GetUser() user: AuthenticatedUser,
  ): Promise<PropertyDetailDto> {
    return this.propertiesService.updateStatus(id, dto, user);
  }

  @Put(':id/save')
  @Roles(UserRole.user)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Save a listing (safe to repeat)' })
  @ApiResponse({ status: 204, description: 'Saved' })
  @ApiResponse({ status: 404, description: 'Listing not found or not visible to users' })
  async save(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.savedPropertiesService.save(user.id, id);
  }

  @Delete(':id/save')
  @Roles(UserRole.user)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unsave a listing (safe to repeat)' })
  @ApiResponse({ status: 204, description: 'Removed from saved' })
  async unsave(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.savedPropertiesService.unsave(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(...MANAGERS)
  @ApiOperation({ summary: 'Delete a property (soft delete)' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({ status: 403, description: 'Not your listing' })
  @ApiResponse({ status: 404, description: 'Property not found' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.propertiesService.remove(id, user);
  }
}
