import type { EnquiryStatus, UserRole, UserStatus } from '../../generated/prisma/enums.js';
import type { MessageDto } from '../enquiries/dto/message-response.dto.js';
import type { NotificationDto } from '../notifications/dto/notification-response.dto.js';

/** Room every socket of one user joins. */
export const userRoom = (userId: string) => `user:${userId}`;
/** Room admin and superAdmin sockets join (they see every enquiry). */
export const ADMINS_ROOM = 'admins';

/** Who did it, so clients can skip events they caused themselves. */
export interface EnquiryEvent {
  id: string;
  status: EnquiryStatus;
  propertyId: string;
  propertyTitle: string;
  userId: string;
  userName: string;
  agentId: string;
  agentName: string;
  hasReply: boolean;
  actorId: string;
}

/** A message was sent, edited or deleted for everyone. Each recipient gets their own view of it. */
export interface MessageEvent {
  enquiryId: string;
  message: MessageDto;
  actorId: string;
}

/** "Delete for me": only the person's own devices hear about it. */
export interface MessageHiddenEvent {
  enquiryId: string;
  messageId: string;
}

/** A participant read the thread up to readAt (for "seen" ticks and unread badges). */
export interface EnquiryReadEvent {
  enquiryId: string;
  side: 'buyer' | 'agent';
  readerId: string;
  readAt: string;
}

/** "Delete chat": only the person's own devices hear about it. */
export interface EnquiryClearedEvent {
  enquiryId: string;
  clearedAt: string;
}

/** A notification was created, or an unread one was bumped (same id: replace it). */
export interface NotificationEvent {
  notification: NotificationDto;
  unread: number;
}

/** Read on another device (ids, or every one with all: true). */
export interface NotificationReadEvent {
  ids: string[];
  all: boolean;
  unread: number;
}

export interface AccountStatusEvent {
  status: UserStatus;
  reason: string | null;
}

/** Events the server sends. Keep in step with the app's realtime types. */
export interface ServerToClientEvents {
  'enquiry:created': (event: EnquiryEvent) => void;
  'enquiry:updated': (event: EnquiryEvent) => void;
  'enquiry:read': (event: EnquiryReadEvent) => void;
  'enquiry:cleared': (event: EnquiryClearedEvent) => void;
  'message:new': (event: MessageEvent) => void;
  'message:updated': (event: MessageEvent) => void;
  'message:hidden': (event: MessageHiddenEvent) => void;
  'account:status': (event: AccountStatusEvent) => void;
  'notification:new': (event: NotificationEvent) => void;
  'notification:read': (event: NotificationReadEvent) => void;
}

/** Events the app sends: which conversation is on screen, so it gets no notification for it. */
export interface ClientToServerEvents {
  'chat:open': (enquiryId: string) => void;
  'chat:close': () => void;
}

/** Per-socket state. */
export interface SocketData {
  userId: string;
  role: UserRole;
  openEnquiryId: string | null;
}
