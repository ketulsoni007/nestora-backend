import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type OnGatewayInit, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';

import { UserRole, UserStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AccessTokenPayload } from '../auth/auth.utils.js';
import { ADMINS_ROOM, type ServerToClientEvents, userRoom } from './realtime.events.js';

type SocketData = { userId: string; role: UserRole };
type RealtimeNamespace = Namespace<Record<string, never>, ServerToClientEvents, Record<string, never>, SocketData>;
type RealtimeSocket = Socket<Record<string, never>, ServerToClientEvents, Record<string, never>, SocketData>;

/**
 * Socket.IO at /realtime. Server → client only: the app listens and refreshes
 * what changed. A socket must present a valid access token from an active
 * account (same rules as the REST API) and joins its user's room; admins also
 * join the admins room.
 */
@WebSocketGateway({ namespace: '/realtime', cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayInit {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: RealtimeNamespace;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: RealtimeNamespace) {
    // Middleware, so a rejected socket gets a connect_error the app can act on
    // (refresh the token and connect again) instead of a silent disconnect.
    server.use((socket: RealtimeSocket, next) => {
      this.authenticate(socket)
        .then(() => next())
        .catch(() => next(new Error('unauthorized')));
    });
  }

  private async authenticate(socket: RealtimeSocket) {
    const auth = socket.handshake.auth as { token?: unknown } | undefined;
    const header = socket.handshake.headers.authorization;
    const token =
      typeof auth?.token === 'string' ? auth.token : header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new Error('missing token');

    const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, status: true, deletedAt: true },
    });
    if (!user || user.deletedAt || user.status !== UserStatus.active) throw new Error('inactive');

    socket.data = { userId: user.id, role: user.role };
    await socket.join(userRoom(user.id));
    if (user.role === UserRole.admin || user.role === UserRole.superAdmin) {
      await socket.join(ADMINS_ROOM);
    }
    this.logger.debug(`socket ${socket.id} joined as ${user.role} ${user.id}`);
  }
}
