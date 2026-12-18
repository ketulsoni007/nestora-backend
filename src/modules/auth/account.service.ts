import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
    UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import { FileUploadService } from '../../common/file-upload/file-upload.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
    EnquiryStatus,
    ListingStatus,
    UserRole,
    UserStatus,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { type AuthenticatedUser, PUBLIC_USER_SELECT } from './auth.utils.js';
import type {
    AccountSummaryDto,
    ChangePasswordDto,
    UpdateProfileDto,
} from './dto/account.dto.js';
import type { UserResponseDto } from './dto/user-response.dto.js';
import { phoneVariants } from '../../common/transforms/phone.transform.js';

const AVATAR_BUCKET = 'profile-pictures';
const SALT_ROUNDS = 12;
const OPEN_ENQUIRY = { in: [EnquiryStatus.new, EnquiryStatus.in_progress] };

type Actor = Pick<AuthenticatedUser, 'id' | 'role' | 'sessionId'>;

/** The signed-in user's own account: profile, password, devices, deletion. */
@Injectable()
export class AccountService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly files: FileUploadService,
    ) {}

    async summary(actor: Actor): Promise<AccountSummaryDto> {
        const isAgent = actor.role === UserRole.agent;
        const enquiryWhere: Prisma.EnquiryWhereInput = isAgent
            ? { agentId: actor.id }
            : { userId: actor.id };

        const [user, savedCount, enquiryCount, openEnquiryCount, listingCount, activeListingCount, sessionCount] =
            await Promise.all([
                this.prisma.user.findUniqueOrThrow({
                    where: { id: actor.id },
                    select: { createdAt: true, lastLoginAt: true },
                }),
                isAgent ? 0 : this.prisma.savedProperty.count({ where: { userId: actor.id } }),
                this.prisma.enquiry.count({ where: enquiryWhere }),
                this.prisma.enquiry.count({ where: { ...enquiryWhere, status: OPEN_ENQUIRY } }),
                isAgent
                    ? this.prisma.property.count({ where: { agentId: actor.id, deletedAt: null } })
                    : 0,
                isAgent
                    ? this.prisma.property.count({
                          where: { agentId: actor.id, deletedAt: null, status: ListingStatus.active },
                      })
                    : 0,
                this.prisma.userSession.count({
                    where: { userId: actor.id, expiresAt: { gt: new Date() } },
                }),
            ]);

        return {
            memberSince: user.createdAt,
            lastLoginAt: user.lastLoginAt,
            savedCount,
            enquiryCount,
            openEnquiryCount,
            listingCount,
            activeListingCount,
            sessionCount,
        };
    }

    /** Name, phone, agency (agents) and photo. A new photo replaces the old file. */
    async updateProfile(
        actor: Actor,
        dto: UpdateProfileDto,
        profileImage?: Express.Multer.File,
    ): Promise<UserResponseDto> {
        this.assertNotDemoAdmin(actor);
        const current = await this.prisma.user.findFirst({
            where: { id: actor.id, deletedAt: null },
            select: { avatarUrl: true, phone: true },
        });
        if (!current) throw new NotFoundException('Account not found');

        if (dto.phone && dto.phone !== current.phone) {
            const taken = await this.prisma.user.findFirst({
                where: { phone: { in: phoneVariants(dto.phone) }, id: { not: actor.id } },
                select: { id: true },
            });
            if (taken) throw new ConflictException('User with this phone number already exists');
        }

        const data: Prisma.UserUpdateInput = {};
        if (dto.fullName !== undefined) data.fullName = dto.fullName;
        if (dto.phone !== undefined) data.phone = dto.phone;
        if (dto.agencyName !== undefined) {
            if (actor.role !== UserRole.agent) {
                throw new BadRequestException('Only agents have an agency name');
            }
            if (!dto.agencyName) throw new BadRequestException('Agency name is required for agents');
            data.agencyName = dto.agencyName;
        }

        const newAvatarUrl = profileImage
            ? await this.files.uploadFile(profileImage, AVATAR_BUCKET, actor.id)
            : null;
        if (newAvatarUrl) data.avatarUrl = newAvatarUrl;
        else if (dto.removeAvatar) data.avatarUrl = null;

        if (Object.keys(data).length === 0) {
            throw new BadRequestException('Nothing to update');
        }

        let user: UserResponseDto;
        try {
            user = await this.prisma.user.update({
                where: { id: actor.id },
                data,
                select: PUBLIC_USER_SELECT,
            });
        } catch (error) {
            if (newAvatarUrl) await this.files.deleteFile(newAvatarUrl, AVATAR_BUCKET);
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
                throw new ConflictException('User with this phone number already exists');
            }
            throw error;
        }

        // Saved: the replaced or removed photo can go.
        if (current.avatarUrl && 'avatarUrl' in data) {
            await this.files.deleteFile(current.avatarUrl, AVATAR_BUCKET);
        }
        return user;
    }

    /** Also signs out every other device; this one stays signed in. */
    async changePassword(actor: Actor, dto: ChangePasswordDto): Promise<void> {
        this.assertNotDemoAdmin(actor);
        await this.assertPassword(actor.id, dto.currentPassword, 'Current password is incorrect');
        if (dto.currentPassword === dto.newPassword) {
            throw new BadRequestException('The new password must be different from the current one');
        }

        const password = await bcrypt.hash(dto.newPassword, SALT_ROUNDS);
        await this.prisma.$transaction([
            this.prisma.user.update({ where: { id: actor.id }, data: { password }, select: { id: true } }),
            this.prisma.userSession.deleteMany({
                where: { userId: actor.id, ...(actor.sessionId ? { id: { not: actor.sessionId } } : {}) },
            }),
        ]);
    }

    /** Signs out every device except this one. Returns how many were signed out. */
    async logoutOtherDevices(actor: Actor): Promise<number> {
        this.assertNotDemoAdmin(actor);
        const { count } = await this.prisma.userSession.deleteMany({
            where: { userId: actor.id, ...(actor.sessionId ? { id: { not: actor.sessionId } } : {}) },
        });
        return count;
    }

    /**
     * Deletes the account (buyers and agents). The row is kept for the records
     * other people still see (their chats), but the personal details are wiped
     * and the email and phone become free to register again. Open enquiries are
     * closed; an agent's listings disappear for buyers.
     */
    async deleteAccount(actor: Actor, password: string): Promise<void> {
        if (actor.role === UserRole.admin || actor.role === UserRole.superAdmin) {
            throw new ForbiddenException('Admin accounts cannot be deleted from the app');
        }
        await this.assertPassword(actor.id, password, 'Password is incorrect');

        const user = await this.prisma.user.findUniqueOrThrow({
            where: { id: actor.id },
            select: { avatarUrl: true },
        });

        const now = new Date();
        const tag = actor.id.replace(/-/g, '');
        await this.prisma.$transaction([
            this.prisma.enquiry.updateMany({
                where: { userId: actor.id, status: OPEN_ENQUIRY },
                data: { status: EnquiryStatus.closed, closedAt: now },
            }),
            this.prisma.userSession.deleteMany({ where: { userId: actor.id } }),
            this.prisma.user.update({
                where: { id: actor.id },
                data: {
                    fullName: 'Deleted user',
                    email: `deleted+${tag}@deleted.nestora`,
                    phone: `del${tag.slice(0, 17)}`,
                    avatarUrl: null,
                    agencyName: null,
                    status: UserStatus.inactive,
                    deletedAt: now,
                    // Nobody can sign in with it any more.
                    password: await bcrypt.hash(`${tag}${now.getTime()}${Math.random()}`, 4),
                },
                select: { id: true },
            }),
        ]);

        if (user.avatarUrl) await this.files.deleteFile(user.avatarUrl, AVATAR_BUCKET);
    }

    /**
     * admin is the view-only demo role, and its login is shared: one visitor must not
     * rename it, change its password or sign the others out.
     */
    private assertNotDemoAdmin(actor: Actor) {
        if (actor.role === UserRole.admin) {
            throw new ForbiddenException('The demo admin account is view-only');
        }
    }

    private async assertPassword(userId: string, password: string, message: string) {
        const user = await this.prisma.user.findFirst({
            where: { id: userId, deletedAt: null },
            select: { password: true },
        });
        if (!user) throw new UnauthorizedException('Account not found');
        // 400, not 401: a 401 would make the app think the session expired.
        if (!(await bcrypt.compare(password, user.password))) throw new BadRequestException(message);
    }
}
