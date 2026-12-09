import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';

import { PrismaService } from '../../../prisma/prisma.service.js';
import { UserStatus } from '../../../generated/prisma/enums.js';
import {
  AuthenticatedUser,
  hashToken,
  RefreshTokenPayload,
  tokenHashMatches,
} from '../auth.utils.js';

/** request.user for the refresh endpoint. */
export interface RefreshRequestUser extends AuthenticatedUser {
  /** Hash of the token that was just verified; used for the atomic rotation. */
  tokenHash: string;
}

@Injectable()
export class RefreshTokenStrategy extends PassportStrategy(
  Strategy,
  'JWT-refresh',
) {
  private readonly logger = new Logger(RefreshTokenStrategy.name);

  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(
    req: Request,
    payload: Partial<RefreshTokenPayload>,
  ): Promise<RefreshRequestUser> {
    const refreshToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);

    // Tokens issued before sessions existed have no `sid`: log in again.
    if (!refreshToken || !payload.sub || !payload.sid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      select: {
        userId: true,
        tokenHash: true,
        expiresAt: true,
        user: {
          select: { id: true, email: true, role: true, status: true, deletedAt: true },
        },
      },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Session expired. Please log in again');
    }

    if (!tokenHashMatches(refreshToken, session.tokenHash)) {
      // A validly signed token for this session that is not the latest one:
      // an old token is being reused, which means it may have been stolen.
      // End the session so neither copy can be used any more.
      this.logger.warn(
        `Refresh token reuse detected; revoking session ${payload.sid}`,
      );
      await this.prisma.userSession.deleteMany({ where: { id: payload.sid } });
      throw new UnauthorizedException('Session expired. Please log in again');
    }

    const { user } = session;
    if (user.deletedAt || user.status !== UserStatus.active) {
      throw new UnauthorizedException('User account is not active');
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      sessionId: payload.sid,
      tokenHash: hashToken(refreshToken),
    };
  }
}
