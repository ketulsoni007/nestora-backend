import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Patch,
    Post,
    UploadedFile,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { StrictThrottle } from '../../common/decorators/custom-throttler.decorator.js';
import { GetUser } from '../../common/decorators/get-user.decorator.js';
import { ImageUpload } from '../../common/decorators/image-upload.decorator.js';
import { JwtAuthGuard } from '../../common/guard/jwt-auth-guard.js';
import { AccountService } from './account.service.js';
import type { AuthenticatedUser } from './auth.utils.js';
import {
    AccountSummaryDto,
    ChangePasswordDto,
    DeleteAccountDto,
    MessageResponseDto,
    UpdateProfileDto,
} from './dto/account.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';

/** My own account. GET /auth/me (the profile itself) stays in AuthController. */
@ApiTags('Account')
@ApiBearerAuth('JWT-auth')
@Controller('auth/me')
@UseGuards(JwtAuthGuard)
export class AccountController {
    constructor(private readonly accountService: AccountService) {}

    @Get('summary')
    @ApiOperation({ summary: 'Numbers for the profile screen' })
    @ApiResponse({ status: 200, type: AccountSummaryDto })
    summary(@GetUser() user: AuthenticatedUser): Promise<AccountSummaryDto> {
        return this.accountService.summary(user);
    }

    @Patch()
    @ImageUpload({ fieldName: 'profileImage', dto: UpdateProfileDto })
    @ApiOperation({
        summary: 'Edit my profile',
        description: 'Multipart. Send only what changes. removeAvatar=true clears the photo. Email cannot be changed.',
    })
    @ApiResponse({ status: 200, type: UserResponseDto })
    @ApiResponse({ status: 409, description: 'Phone number already used' })
    updateProfile(
        @GetUser() user: AuthenticatedUser,
        @Body() dto: UpdateProfileDto,
        @UploadedFile() profileImage?: Express.Multer.File,
    ): Promise<UserResponseDto> {
        return this.accountService.updateProfile(user, dto, profileImage);
    }

    @Post('password')
    @StrictThrottle()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Change my password', description: 'Other devices are signed out.' })
    @ApiResponse({ status: 200, type: MessageResponseDto })
    @ApiResponse({ status: 400, description: 'Current password is wrong, or the new one is not allowed' })
    async changePassword(
        @GetUser() user: AuthenticatedUser,
        @Body() dto: ChangePasswordDto,
    ): Promise<MessageResponseDto> {
        await this.accountService.changePassword(user, dto);
        return { message: 'Password changed' };
    }

    @Post('logout-others')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Sign out every other device' })
    @ApiResponse({ status: 200, type: MessageResponseDto })
    async logoutOthers(@GetUser() user: AuthenticatedUser): Promise<MessageResponseDto> {
        const count = await this.accountService.logoutOtherDevices(user);
        return { message: `Signed out of ${count} other device(s)` };
    }

    @Delete()
    @StrictThrottle()
    @HttpCode(HttpStatus.NO_CONTENT)
    @ApiOperation({
        summary: 'Delete my account',
        description: 'Buyers and agents. Needs the password. Personal details are wiped; this cannot be undone.',
    })
    @ApiResponse({ status: 204 })
    async deleteAccount(@GetUser() user: AuthenticatedUser, @Body() dto: DeleteAccountDto): Promise<void> {
        await this.accountService.deleteAccount(user, dto.password);
    }
}
