import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    ParseBoolPipe,
    ParseUUIDPipe,
    Patch,
    Post,
    Query,
    UploadedFile,
    UseGuards,
} from '@nestjs/common';
import {
    ApiBearerAuth,
    ApiOperation,
    ApiQuery,
    ApiResponse,
    ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { RolesGuard } from '../../common/guard/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { ImageUpload } from '../../common/decorators/image-upload.decorator.js';
import { AmenitiesService } from './amenities.service.js';
import { UserRole } from '../../generated/prisma/enums.js';
import { CreateAmenityDto } from './dto/create-amenity.dto.js';
import { UpdateAmenityDto } from './dto/update-amenity.dto.js';
import { AmenityResponseDto } from './dto/amenity-response.dto.js';
import { AmenityOptionDto } from './dto/amenity-option.dto.js';
import { PaginatedResponseDto } from '../../common/dto/pagination.dto.js';
import { AmenityQueryDto } from './dto/amenity-query.dto.js';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator.js';

@ApiTags('Amenities')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('amenities')
export class AmenitiesController {
    constructor(private readonly amenitiesService: AmenitiesService) { }

    @Post('store')
    @HttpCode(HttpStatus.CREATED)
    @UseGuards(RolesGuard)
    @Roles(UserRole.superAdmin)
    @ImageUpload({ fieldName: 'amenityImage', dto: CreateAmenityDto })
    @ApiOperation({ summary: 'Create a new amenity' })
    @ApiResponse({
        status: 201,
        description: 'Amenity created successfully',
        type: AmenityResponseDto,
    })
    @ApiResponse({ status: 400, description: 'Invalid input data or image' })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 403, description: 'Forbidden' })
    @ApiResponse({ status: 409, description: 'Amenity name already exists' })
    async create(
        @Body() createAmenityDto: CreateAmenityDto,
        @UploadedFile() amenityImage?: Express.Multer.File,
    ): Promise<AmenityResponseDto> {
        return this.amenitiesService.create(createAmenityDto, amenityImage);
    }

    @Get()
    @ApiOperation({
        summary: 'Get amenities (paginated)',
        description:
            'Returns a page of active amenities. admin and superAdmin can pass includeInactive=true to also get inactive ones; for other roles the flag is ignored. Use the search query to filter by name. For dropdowns use GET /amenities/options instead.',
    })
    @ApiPaginatedResponse(AmenityResponseDto, 'Paginated list of amenities')
    @ApiResponse({ status: 400, description: 'Invalid query parameters' })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    async findAll(
        @GetUser('role') role: UserRole,
        @Query() query: AmenityQueryDto,
    ): Promise<PaginatedResponseDto<AmenityResponseDto>> {
        const isAdminLevel =
            role === UserRole.admin || role === UserRole.superAdmin;
 
        return this.amenitiesService.findAll(
            query,
            isAdminLevel && query.includeInactive === true,
        );
    }

    @Get('options')
    @ApiOperation({
        summary: 'Get amenity options for dropdowns',
        description:
            'Returns active amenities with only id, name and imageUrl, sorted by display order.',
    })
    @ApiResponse({
        status: 200,
        description: 'List of amenity options',
        type: [AmenityOptionDto],
    })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    async findOptions(): Promise<AmenityOptionDto[]> {
        return this.amenitiesService.findOptions();
    }

    @Get(':id')
    @UseGuards(RolesGuard)
    @Roles(UserRole.admin, UserRole.superAdmin)
    @ApiOperation({ summary: 'Get an amenity by id' })
    @ApiResponse({
        status: 200,
        description: 'Amenity details',
        type: AmenityResponseDto,
    })
    @ApiResponse({ status: 400, description: 'Invalid id format' })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 403, description: 'Forbidden' })
    @ApiResponse({ status: 404, description: 'Amenity not found' })
    async findOne(
        @Param('id', ParseUUIDPipe) id: string,
    ): Promise<AmenityResponseDto> {
        return this.amenitiesService.findOne(id);
    }

    @Patch(':id')
    @UseGuards(RolesGuard)
    @Roles(UserRole.superAdmin)
    @ImageUpload({ fieldName: 'amenityImage', dto: UpdateAmenityDto })
    @ApiOperation({
        summary: 'Update an amenity',
        description:
            'Send a new amenityImage file to replace the image, or removeImage=true to clear it.',
    })
    @ApiResponse({
        status: 200,
        description: 'Amenity updated successfully',
        type: AmenityResponseDto,
    })
    @ApiResponse({ status: 400, description: 'Invalid input data or image' })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 403, description: 'Forbidden' })
    @ApiResponse({ status: 404, description: 'Amenity not found' })
    @ApiResponse({ status: 409, description: 'Amenity name already exists' })
    async update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() updateAmenityDto: UpdateAmenityDto,
        @UploadedFile() amenityImage?: Express.Multer.File,
    ): Promise<AmenityResponseDto> {
        return this.amenitiesService.update(id, updateAmenityDto, amenityImage);
    }

    @Delete(':id')
    @HttpCode(HttpStatus.NO_CONTENT)
    @UseGuards(RolesGuard)
    @Roles(UserRole.superAdmin)
    @ApiOperation({ summary: 'Delete an amenity' })
    @ApiResponse({ status: 204, description: 'Amenity deleted successfully' })
    @ApiResponse({ status: 400, description: 'Invalid id format' })
    @ApiResponse({ status: 401, description: 'Unauthorized' })
    @ApiResponse({ status: 403, description: 'Forbidden' })
    @ApiResponse({ status: 404, description: 'Amenity not found' })
    @ApiResponse({
        status: 409,
        description: 'Amenity is used by properties and cannot be deleted',
    })
    async remove(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
        return this.amenitiesService.remove(id);
    }
}