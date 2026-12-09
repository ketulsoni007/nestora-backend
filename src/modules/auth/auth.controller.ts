import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Post,
    UploadedFile,
    UseGuards,
} from '@nestjs/common';

import {
    ApiBearerAuth,
    ApiOperation,
    ApiResponse,
    ApiTags,
} from '@nestjs/swagger';

import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login-dto.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { RefreshTokenGuard } from './guards/refresh-token.guard.js';
import { ImageUpload } from '../../common/decorators/image-upload.decorator.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import type { AuthenticatedUser } from './auth.utils.js';
import type { RefreshRequestUser } from './strategies/refresh-token-strategy.js';

@Controller('auth')
@ApiTags('Auth')
export class AuthController {
    constructor(
        private readonly authService: AuthService,
    ) { }

    @Post('register')
    @HttpCode(201)
    @ImageUpload({ fieldName: 'profileImage', dto: RegisterDto })
    @ApiOperation({
        summary: 'Register a new user',
        description: 'Creates a new user account',
    })
    @ApiResponse({
        status: 201,
        description: 'User successfully registered',
        type: AuthResponseDto,
    })
    @ApiResponse({
        status: 400,
        description:
            'Bad Request. Validation failed, invalid image, or user already exists',
    })
    @ApiResponse({
        status: 429,
        description:
            'Too Many Requests. Rate limit exceeded',
    })
    @ApiResponse({
        status: 500,
        description: 'Internal Server Error',
    })
    async register(
        @Body() registerDto: RegisterDto,
        @UploadedFile() profileImage?: Express.Multer.File,
    ): Promise<AuthResponseDto> {
        return this.authService.register(
            registerDto,
            profileImage,
        );
    }

    @Post('login')
    @ApiOperation({ summary: 'User Login', description: 'Authenticates a user and return access and refresh tokens' })
    @ApiResponse({
        status: 200,
        description: 'User successfully logged in',
        type: AuthResponseDto
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized. Invalid credentials'
    })
    @ApiResponse({
        status: 403,
        description: 'Forbidden. Account is blocked, pending approval or inactive'
    })
    @ApiResponse({
        status: 429,
        description: 'Too Many Requests. Rate limit exceeded'
    })
    @HttpCode(HttpStatus.OK)
    async login(@Body() loginDto: LoginDto): Promise<AuthResponseDto> {
        return this.authService.login(loginDto)
    }

    @Post('logout')
    @ApiBearerAuth('JWT-auth')
    @ApiOperation({ summary: 'Logout User', description: 'Logout a user and invalidates the refresh token' })
    @ApiResponse({
        status: 200,
        description: 'User successfully logged out'
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized. Invalid or expired refresh token'
    })
    @ApiResponse({
        status: 429,
        description: 'Too Many Requests. Rate limit exceeded'
    })
    @HttpCode(HttpStatus.OK)
    @UseGuards(JwtAuthGuard)
    async logout(@GetUser() user: AuthenticatedUser): Promise<{ message: string }> {
        await this.authService.logout(user.id, user.sessionId);
        return { message: 'Successfully logged out' }
    }

    @Post('refresh')
    @ApiBearerAuth('JWT-refresh')
    @ApiOperation({ summary: 'Refresh access token', description: 'Generates new access token using a valid refresh token' })
    @ApiResponse({
        status: 200,
        description: 'New refresh token generated successfully',
        type: AuthResponseDto
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized. Invalid or expired refresh token'
    })
    @ApiResponse({
        status: 429,
        description: 'Too Many Requests. Rate limit exceeded'
    })
    @HttpCode(HttpStatus.OK)
    @UseGuards(RefreshTokenGuard)
    async refresh(@GetUser() user: RefreshRequestUser): Promise<AuthResponseDto> {
        return this.authService.refreshTokens(user.id, user.sessionId, user.tokenHash)
    }

    @Get('me')
    @UseGuards(JwtAuthGuard)
    @ApiBearerAuth('JWT-auth')
    @ApiOperation({
        summary: 'Get current user',
        description: 'Returns the currently authenticated user profile',
    })
    @ApiResponse({
        status: 200,
        description: 'Current user retrieved successfully',
    })
    @ApiResponse({
        status: 401,
        description: 'Unauthorized. Invalid or expired access token',
    })
    async getMe(
        @GetUser('id') userId: string,
    ): Promise<UserResponseDto> {
        return this.authService.getMe(userId);
    }
}