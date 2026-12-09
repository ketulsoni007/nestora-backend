import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { PrismaService } from '../../../prisma/prisma.service.js';
import { UserStatus } from '../../../generated/prisma/enums.js';
import { AccessTokenPayload, AuthenticatedUser } from '../auth.utils.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        private readonly prisma: PrismaService,
        configService: ConfigService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            // No fallback: a missing secret must stop the app, not weaken it.
            secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
        });
    }

    async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            select: { id: true, email: true, role: true, status: true, deletedAt: true },
        });

        // Blocked, pending or deleted users lose access immediately, even
        // with an access token that has not expired yet.
        if (!user || user.deletedAt || user.status !== UserStatus.active) {
            throw new UnauthorizedException('User not found or not active');
        }

        return {
            id: user.id,
            email: user.email,
            role: user.role,
            sessionId: payload.sid,
        };
    }
}
