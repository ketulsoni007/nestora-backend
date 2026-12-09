import { createHash, timingSafeEqual } from 'crypto';
import type { JwtSignOptions } from '@nestjs/jwt';

import { Prisma } from '../../generated/prisma/client.js';
import { UserRole, UserStatus } from '../../generated/prisma/enums.js';

type ExpiresIn = NonNullable<JwtSignOptions['expiresIn']>;

/** Payload of the access token. `sid` is the session (device) id. */
export interface AccessTokenPayload {
    sub: string;
    email: string;
    role: UserRole;
    sid: string;
}

/** Payload of the refresh token. `jti` makes every rotated token unique. */
export interface RefreshTokenPayload {
    sub: string;
    sid: string;
    jti: string;
}

/** What JwtStrategy and RefreshTokenStrategy put on `request.user`. */
export interface AuthenticatedUser {
    id: string;
    email: string;
    role: UserRole;
    sessionId: string;
}

/** Fields safe to send to the client. */
export const PUBLIC_USER_SELECT = {
    id: true,
    email: true,
    fullName: true,
    phone: true,
    avatarUrl: true,
    agencyName: true,
    role: true,
} satisfies Prisma.UserSelect;

/**
 * Reads an expiry from env: plain digits are seconds ("900"),
 * anything else is passed through ("15m", "7d").
 */
export function parseExpiresIn(
    value: string | undefined,
    fallback: ExpiresIn,
): ExpiresIn {
    const trimmed = value?.trim();
    if (!trimmed) return fallback;
    return /^\d+$/.test(trimmed) ? Number(trimmed) : (trimmed as ExpiresIn);
}

/**
 * Refresh tokens are long, random and short-lived, so SHA-256 is the right hash.
 * Do not use bcrypt here: it ignores everything after 72 bytes, and JWTs of the
 * same user share their first 72 bytes.
 */
export function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

export function tokenHashMatches(token: string, storedHash: string): boolean {
    const a = Buffer.from(hashToken(token), 'hex');
    const b = Buffer.from(storedHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
}

export function normalizeEmail(email: unknown): unknown {
    return typeof email === 'string' ? email.trim().toLowerCase() : email;
}

/** Message for a user who exists but may not sign in, or null if allowed. */
export function inactiveAccountMessage(
    status: UserStatus,
    blockedReason?: string | null,
): string | null {
    switch (status) {
        case UserStatus.active:
            return null;
        case UserStatus.blocked:
            return blockedReason
                ? `Your account has been blocked: ${blockedReason}`
                : 'Your account has been blocked';
        case UserStatus.pending:
            return 'Your account is awaiting approval';
        default:
            return 'Your account is not active';
    }
}
