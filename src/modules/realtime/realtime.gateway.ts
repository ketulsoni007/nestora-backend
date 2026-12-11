import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';

import { UserRole, UserStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AccessTokenPayload } from '../auth/auth.utils.js';
import {
  ADMINS_ROOM,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketData,
  userRoom,
} from './realtime.events.js';

type RealtimeNamespace = Namespace<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type RealtimeSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Socket.IO at /realtime. Mostly server → client: the app listens and
 * refreshes what changed. The only client messages say which conversation is
 * on screen (chat:open / chat:close), so no notification is made for it. A socket must present a valid access token from an active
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

    socket.data = { userId: user.id, role: user.role, openEnquiryId: null };
    await socket.join(userRoom(user.id));
    if (user.role === UserRole.admin || user.role === UserRole.superAdmin) {
      await socket.join(ADMINS_ROOM);
    }
    this.logger.debug(`socket ${socket.id} joined as ${user.role} ${user.id}`);
  }

  // Only affects this user's own notifications, so no access check is needed.
  @SubscribeMessage('chat:open')
  openChat(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() enquiryId: unknown) {
    socket.data.openEnquiryId = typeof enquiryId === 'string' && UUID.test(enquiryId) ? enquiryId : null;
  }

  @SubscribeMessage('chat:close')
  closeChat(@ConnectedSocket() socket: RealtimeSocket) {
    socket.data.openEnquiryId = null;
  }

  /** Is this conversation on screen on any of the user's devices? */
  async isViewingChat(userId: string, enquiryId: string): Promise<boolean> {
    const sockets = await this.server.in(userRoom(userId)).fetchSockets();
    return sockets.some((socket) => socket.data.openEnquiryId === enquiryId);
  }
}
