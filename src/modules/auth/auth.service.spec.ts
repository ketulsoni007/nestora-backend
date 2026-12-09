import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Request } from 'express';
import { vi } from 'vitest';

import type { FileUploadService } from '../../common/file-upload/file-upload.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { hashToken, parseExpiresIn, tokenHashMatches } from './auth.utils.js';
import { LoginDto } from './dto/login-dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { RefreshTokenStrategy } from './strategies/refresh-token-strategy.js';

const ACCESS_SECRET = 'test-access-secret';
const REFRESH_SECRET = 'test-refresh-secret';

const config = new ConfigService({
  JWT_SECRET: ACCESS_SECRET,
  JWT_REFRESH_SECRET: REFRESH_SECRET,
});
const jwt = new JwtService({ secret: ACCESS_SECRET, signOptions: { expiresIn: '15m' } });

function createPrismaMock() {
  return {
    user: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    userSession: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
}

function createService(prisma = createPrismaMock()) {
  const uploads = { uploadFile: vi.fn(), deleteFile: vi.fn() };
  const service = new AuthService(
    prisma as unknown as PrismaService,
    jwt,
    uploads as unknown as FileUploadService,
    config,
  );
  return { service, prisma, uploads };
}

const baseUser = {
  id: 'user-1',
  email: 'john@example.com',
  fullName: 'John Doe',
  phone: '+919876543210',
  avatarUrl: null,
  agencyName: null,
  role: 'user' as const,
};

describe('refresh token hashing', () => {
  it('does not accept an older token of the same user (bcrypt 72-byte bug)', async () => {
    const payload = { sub: baseUser.id, sid: 'session-1' };
    const oldToken = await jwt.signAsync({ ...payload, jti: 'a' }, { secret: REFRESH_SECRET });
    const newToken = await jwt.signAsync({ ...payload, jti: 'b' }, { secret: REFRESH_SECRET });

    // Proves the old approach was broken...
    expect(await bcrypt.compare(oldToken, await bcrypt.hash(newToken, 4))).toBe(true);
    // ...and the new one is not.
    expect(tokenHashMatches(oldToken, hashToken(newToken))).toBe(false);
    expect(tokenHashMatches(newToken, hashToken(newToken))).toBe(true);
  });

  it('parses expiry values from env', () => {
    expect(parseExpiresIn('900', '15m')).toBe(900);
    expect(parseExpiresIn('7d', '15m')).toBe('7d');
    expect(parseExpiresIn(undefined, '15m')).toBe('15m');
    expect(parseExpiresIn('  ', '15m')).toBe('15m');
  });
});

describe('RegisterDto', () => {
  const valid = {
    fullName: 'John Doe',
    email: '  John@Example.COM ',
    phone: '+919876543210',
    password: 'StrongP@ss1',
    role: 'user',
  };

  it('accepts user and agent and lowercases the email', async () => {
    const dto = plainToInstance(RegisterDto, valid);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.email).toBe('john@example.com');

    const agent = plainToInstance(RegisterDto, { ...valid, role: 'agent', agencyName: 'ABC' });
    expect(await validate(agent)).toHaveLength(0);
  });

  it.each(['admin', 'superAdmin'])('rejects self-registering as %s', async (role) => {
    const errors = await validate(plainToInstance(RegisterDto, { ...valid, role }));
    expect(errors.map((e) => e.property)).toContain('role');
  });

  it('requires an agency name for agents', async () => {
    const errors = await validate(plainToInstance(RegisterDto, { ...valid, role: 'agent', agencyName: '  ' }));
    expect(errors.map((e) => e.property)).toContain('agencyName');
  });

  it('lowercases the login email', () => {
    expect(plainToInstance(LoginDto, { email: 'A@B.COM', password: 'x' }).email).toBe('a@b.com');
  });
});

describe('AuthService.login', () => {
  const password = 'StrongP@ss1';
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(password, 4);
  });

  it('rejects an unknown email with 401', async () => {
    const { service, prisma } = createService();
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(service.login({ email: 'x@y.com', password })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a wrong password with 401', async () => {
    const { service, prisma } = createService();
    prisma.user.findFirst.mockResolvedValue({ ...baseUser, password: passwordHash, status: 'active', blockedReason: null });

    await expect(service.login({ email: baseUser.email, password: 'Wrong@123' })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a blocked user with 403 and the reason', async () => {
    const { service, prisma } = createService();
    prisma.user.findFirst.mockResolvedValue({ ...baseUser, password: passwordHash, status: 'blocked', blockedReason: 'Spam' });

    const error = await service.login({ email: baseUser.email, password }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ForbiddenException);
    expect((error as ForbiddenException).message).toContain('Spam');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('creates a session holding only a hash and updates lastLoginAt', async () => {
    const { service, prisma } = createService();
    prisma.user.findFirst.mockResolvedValue({ ...baseUser, password: passwordHash, status: 'active', blockedReason: null });

    const result = await service.login({ email: baseUser.email, password });

    expect(result.user).toEqual(baseUser); // no password/status leaked
    const { data } = prisma.user.update.mock.calls[0][0];
    expect(data.lastLoginAt).toBeInstanceOf(Date);
    expect(data.sessions.create.tokenHash).toBe(hashToken(result.refreshToken));

    const access = jwt.verify<{ sid: string; role: string }>(result.accessToken);
    expect(access.sid).toBe(data.sessions.create.id);
    expect(access.role).toBe('user');
  });
});

describe('AuthService.register', () => {
  const dto = {
    fullName: 'John Doe',
    email: 'john@example.com',
    phone: '+919876543210',
    password: 'StrongP@ss1',
    role: 'user' as const,
  };

  it('rejects a taken email before uploading anything', async () => {
    const { service, prisma, uploads } = createService();
    prisma.user.findFirst.mockResolvedValue({ email: 'John@Example.com' });

    const error = await service.register(dto, {} as Express.Multer.File).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).message).toContain('email already exists');
    expect(uploads.uploadFile).not.toHaveBeenCalled();
  });

  it('deletes the uploaded avatar if creating the user fails', async () => {
    const { service, prisma, uploads } = createService();
    prisma.user.findFirst.mockResolvedValue(null);
    uploads.uploadFile.mockResolvedValue('https://cdn/avatar.jpg');
    prisma.user.create.mockRejectedValue(new Error('db down'));

    await expect(service.register(dto, {} as Express.Multer.File)).rejects.toThrow();
    expect(uploads.deleteFile).toHaveBeenCalledWith('https://cdn/avatar.jpg', 'profile-pictures');
  });

  it('writes user, avatar and session in one insert', async () => {
    const { service, prisma, uploads } = createService();
    prisma.user.findFirst.mockResolvedValue(null);
    uploads.uploadFile.mockResolvedValue('https://cdn/avatar.jpg');
    prisma.user.create.mockImplementation(({ data }) => Promise.resolve({ ...baseUser, id: data.id, avatarUrl: data.avatarUrl }));

    const result = await service.register(dto, {} as Express.Multer.File);

    const { data } = prisma.user.create.mock.calls[0][0];
    expect(data.avatarUrl).toBe('https://cdn/avatar.jpg');
    expect(uploads.uploadFile).toHaveBeenCalledWith(expect.anything(), 'profile-pictures', data.id);
    expect(data.sessions.create.tokenHash).toBe(hashToken(result.refreshToken));
  });
});

describe('refresh flow', () => {
  async function signRefresh(sid = 'session-1', jti = 'a') {
    return jwt.signAsync({ sub: baseUser.id, sid, jti }, { secret: REFRESH_SECRET, expiresIn: '7d' });
  }

  function requestWith(token: string) {
    return { headers: { authorization: `Bearer ${token}` } } as Request;
  }

  function sessionRow(tokenHash: string, overrides: Record<string, unknown> = {}) {
    return {
      userId: baseUser.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: baseUser.id, email: baseUser.email, role: 'user', status: 'active', deletedAt: null },
      ...overrides,
    };
  }

  it('accepts the current token', async () => {
    const prisma = createPrismaMock();
    const strategy = new RefreshTokenStrategy(config, prisma as unknown as PrismaService);
    const token = await signRefresh();
    prisma.userSession.findUnique.mockResolvedValue(sessionRow(hashToken(token)));

    const user = await strategy.validate(requestWith(token), { sub: baseUser.id, sid: 'session-1' });
    expect(user).toMatchObject({ id: baseUser.id, sessionId: 'session-1', tokenHash: hashToken(token) });
  });

  it('revokes the session when an old token is reused', async () => {
    const prisma = createPrismaMock();
    const strategy = new RefreshTokenStrategy(config, prisma as unknown as PrismaService);
    const oldToken = await signRefresh('session-1', 'old');
    const currentToken = await signRefresh('session-1', 'new');
    prisma.userSession.findUnique.mockResolvedValue(sessionRow(hashToken(currentToken)));

    await expect(
      strategy.validate(requestWith(oldToken), { sub: baseUser.id, sid: 'session-1' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.userSession.deleteMany).toHaveBeenCalledWith({ where: { id: 'session-1' } });
  });

  it('rejects tokens from before sessions existed (no sid)', async () => {
    const prisma = createPrismaMock();
    const strategy = new RefreshTokenStrategy(config, prisma as unknown as PrismaService);

    await expect(
      strategy.validate(requestWith('x'), { sub: baseUser.id }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a blocked user', async () => {
    const prisma = createPrismaMock();
    const strategy = new RefreshTokenStrategy(config, prisma as unknown as PrismaService);
    const token = await signRefresh();
    const row = sessionRow(hashToken(token));
    prisma.userSession.findUnique.mockResolvedValue({ ...row, user: { ...row.user, status: 'blocked' } });

    await expect(
      strategy.validate(requestWith(token), { sub: baseUser.id, sid: 'session-1' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rotation fails if the token was already rotated by a parallel request', async () => {
    const { service, prisma } = createService();
    prisma.user.findFirst.mockResolvedValue(baseUser);
    prisma.userSession.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.refreshTokens(baseUser.id, 'session-1', 'stale-hash')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rotation stores the new hash for the same session', async () => {
    const { service, prisma } = createService();
    prisma.user.findFirst.mockResolvedValue(baseUser);
    prisma.userSession.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.refreshTokens(baseUser.id, 'session-1', 'current-hash');

    const call = prisma.userSession.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'session-1', userId: baseUser.id, tokenHash: 'current-hash' });
    expect(call.data.tokenHash).toBe(hashToken(result.refreshToken));
  });
});

describe('AuthService.logout', () => {
  it('ends only the current session', async () => {
    const { service, prisma } = createService();
    await service.logout(baseUser.id, 'session-1');
    expect(prisma.userSession.deleteMany).toHaveBeenCalledWith({ where: { id: 'session-1', userId: baseUser.id } });
  });

  it('does nothing without a session id', async () => {
    const { service, prisma } = createService();
    await service.logout(baseUser.id, undefined);
    expect(prisma.userSession.deleteMany).not.toHaveBeenCalled();
  });
});
