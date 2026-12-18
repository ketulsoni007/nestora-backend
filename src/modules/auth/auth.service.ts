import {
    ConflictException,
    ForbiddenException,
    HttpException,
    Injectable,
    InternalServerErrorException,
    Logger,
    UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomUUID } from 'crypto';

import { PrismaService } from '../../prisma/prisma.service.js';
import { FileUploadService } from '../../common/file-upload/file-upload.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { UserRole, UserStatus } from '../../generated/prisma/enums.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login-dto.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import {
    AccessTokenPayload,
    hashToken,
    inactiveAccountMessage,
    parseExpiresIn,
    PUBLIC_USER_SELECT,
    RefreshTokenPayload,
} from './auth.utils.js';
import { phoneVariants } from '../../common/transforms/phone.transform.js';

const AVATAR_BUCKET = 'profile-pictures';

interface IssuedTokens {
    accessToken: string;
    refreshToken: string;
    /** Data to store for the session row: never the raw refresh token. */
    session: { tokenHash: string; expiresAt: Date };
}

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);
    private readonly SALT_ROUNDS = 12;

    // Used when the email is unknown, so a failed login takes as long as a
    // wrong password (no user enumeration through response time).
    private readonly dummyPasswordHash = bcrypt.hashSync(
        randomBytes(16).toString('hex'),
        this.SALT_ROUNDS,
    );

    private readonly refreshSecret: string;
    private readonly refreshExpiresIn: ReturnType<typeof parseExpiresIn>;

    constructor(
        private readonly prisma: PrismaService,
        private readonly jwtService: JwtService,
        private readonly fileUploadService: FileUploadService,
        configService: ConfigService,
    ) {
        this.refreshSecret = configService.getOrThrow<string>('JWT_REFRESH_SECRET');
        this.refreshExpiresIn = parseExpiresIn(
            configService.get<string>('JWT_REFRESH_EXPIRES_IN'),
            '7d',
        );
    }

    async register(
        registerDto: RegisterDto,
        profileImage?: Express.Multer.File,
    ): Promise<AuthResponseDto> {
        const { email, password, fullName, role, phone, agencyName } = registerDto;

        await this.assertEmailAndPhoneAvailable(email, phone);

        // Ids are created up front so the avatar can be uploaded first and the
        // user + session are then written in ONE insert. If anything fails
        // there is no half-registered user left behind.
        const userId = randomUUID();
        const sessionId = randomUUID();

        const [hashedPassword, tokens] = await Promise.all([
            bcrypt.hash(password, this.SALT_ROUNDS),
            this.issueTokens({ sub: userId, email, role, sid: sessionId }),
        ]);

        const avatarUrl = profileImage
            ? await this.fileUploadService.uploadFile(
                  profileImage,
                  AVATAR_BUCKET,
                  userId,
              )
            : null;

        try {
            const user = await this.prisma.user.create({
                data: {
                    id: userId,
                    email,
                    password: hashedPassword,
                    fullName,
                    phone,
                    role,
                    avatarUrl,
                    agencyName: role === UserRole.agent ? agencyName : null,
                    lastLoginAt: new Date(),
                    sessions: {
                        create: { id: sessionId, ...tokens.session },
                    },
                },
                select: PUBLIC_USER_SELECT,
            });

            return {
                accessToken: tokens.accessToken,
                refreshToken: tokens.refreshToken,
                user,
            };
        } catch (error) {
            if (avatarUrl) {
                await this.fileUploadService.deleteFile(avatarUrl, AVATAR_BUCKET);
            }

            // Two sign-ups with the same email/phone at the same moment.
            if (this.isUniqueViolation(error)) {
                throw new ConflictException(
                    'User with this email or phone number already exists',
                );
            }

            if (error instanceof HttpException) throw error;

            this.logger.error('Error during user registration', error);
            throw new InternalServerErrorException(
                'An error occurred during user registration',
            );
        }
    }

    async login(loginDto: LoginDto): Promise<AuthResponseDto> {
        const { email, password } = loginDto;

        // Case-insensitive so accounts created before emails were lowercased
        // can still sign in.
        const user = await this.prisma.user.findFirst({
            where: {
                email: { equals: email, mode: 'insensitive' },
                deletedAt: null,
            },
            select: {
                ...PUBLIC_USER_SELECT,
                password: true,
                status: true,
                blockedReason: true,
            },
        });

        const passwordMatches = await bcrypt.compare(
            password,
            user?.password ?? this.dummyPasswordHash,
        );

        if (!user || !passwordMatches) {
            throw new UnauthorizedException('Invalid Email or Password');
        }

        // Only reveal the account state after the password was proven.
        const inactiveMessage = inactiveAccountMessage(
            user.status,
            user.blockedReason,
        );
        if (inactiveMessage) {
            throw new ForbiddenException(inactiveMessage);
        }

        const sessionId = randomUUID();
        const tokens = await this.issueTokens({
            sub: user.id,
            email: user.email,
            role: user.role,
            sid: sessionId,
        });

        await this.prisma.user.update({
            where: { id: user.id },
            data: {
                lastLoginAt: new Date(),
                sessions: {
                    // Housekeeping: drop this user's expired sessions.
                    deleteMany: { expiresAt: { lt: new Date() } },
                    create: { id: sessionId, ...tokens.session },
                },
            },
        });

        const { password: _password, status: _status, blockedReason: _reason, ...publicUser } = user;

        return {
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            user: publicUser,
        };
    }

    /**
     * Rotates the refresh token of one session. The update only succeeds if
     * the stored hash is still the one that was just verified, so two requests
     * racing with the same token cannot both get new tokens.
     */
    async refreshTokens(
        userId: string,
        sessionId: string,
        currentTokenHash: string,
    ): Promise<AuthResponseDto> {
        const user = await this.prisma.user.findFirst({
            where: { id: userId, deletedAt: null, status: UserStatus.active },
            select: PUBLIC_USER_SELECT,
        });

        if (!user) {
            throw new UnauthorizedException('User not found or not active');
        }

        const tokens = await this.issueTokens({
            sub: user.id,
            email: user.email,
            role: user.role,
            sid: sessionId,
        });

        const { count } = await this.prisma.userSession.updateMany({
            where: { id: sessionId, userId, tokenHash: currentTokenHash },
            data: tokens.session,
        });

        if (count === 0) {
            throw new UnauthorizedException('Invalid refresh token');
        }

        return {
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            user,
        };
    }

    /** Ends only the current device's session. */
    async logout(userId: string, sessionId: string | undefined): Promise<void> {
        if (!sessionId) return;

        await this.prisma.userSession.deleteMany({
            where: { id: sessionId, userId },
        });
    }

    async getMe(userId: string): Promise<UserResponseDto> {
        const user = await this.prisma.user.findFirst({
            where: { id: userId, deletedAt: null },
            select: { ...PUBLIC_USER_SELECT, status: true, blockedReason: true },
        });

        if (!user) {
            throw new UnauthorizedException('User account not found');
        }

        const inactiveMessage = inactiveAccountMessage(
            user.status,
            user.blockedReason,
        );
        if (inactiveMessage) {
            throw new UnauthorizedException(inactiveMessage);
        }

        const { status: _status, blockedReason: _reason, ...userProfile } = user;
        return userProfile;
    }

    private async issueTokens(payload: AccessTokenPayload): Promise<IssuedTokens> {
        const refreshPayload: RefreshTokenPayload = {
            sub: payload.sub,
            sid: payload.sid,
            jti: randomUUID(),
        };

        const [accessToken, refreshToken] = await Promise.all([
            // Secret and expiry come from JwtModule (JWT_SECRET, JWT_EXPIRES_IN).
            this.jwtService.signAsync(payload),
            this.jwtService.signAsync(refreshPayload, {
                secret: this.refreshSecret,
                expiresIn: this.refreshExpiresIn,
            }),
        ]);

        const { exp } = this.jwtService.decode<{ exp: number }>(refreshToken);

        return {
            accessToken,
            refreshToken,
            session: {
                tokenHash: hashToken(refreshToken),
                expiresAt: new Date(exp * 1000),
            },
        };
    }

    private async assertEmailAndPhoneAvailable(
        email: string,
        phone: string,
    ): Promise<void> {
        const existing = await this.prisma.user.findFirst({
            where: {
                OR: [
                    { email: { equals: email, mode: 'insensitive' } },
                    { phone: { in: phoneVariants(phone) } },
                ],
            },
            select: { email: true },
        });

        if (!existing) return;

        throw new ConflictException(
            existing.email.toLowerCase() === email
                ? 'User with this email already exists'
                : 'User with this phone number already exists',
        );
    }

    private isUniqueViolation(error: unknown): boolean {
        return (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        );
    }
}
