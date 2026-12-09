import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class RefreshTokenGuard extends AuthGuard('JWT-refresh') {
  private readonly logger = new Logger(RefreshTokenGuard.name);

  handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser,
    info: { message?: string } | undefined,
  ): TUser {
    if (err || !user) {
      const reason =
        (err instanceof Error ? err.message : undefined) ??
        info?.message ??
        'Unknown authentication error';

      this.logger.warn(`Refresh authentication failed: ${reason}`);

      throw err instanceof Error
        ? err
        : new UnauthorizedException(
            info?.message || 'Invalid or expired refresh token',
          );
    }

    return user;
  }
}
