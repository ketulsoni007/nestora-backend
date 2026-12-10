import type { EnquiryStatus, UserStatus } from '../../generated/prisma/enums.js';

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

export interface AccountStatusEvent {
  status: UserStatus;
  reason: string | null;
}

/** Events the server sends. Keep in step with the app's realtime types. */
export interface ServerToClientEvents {
  'enquiry:created': (event: EnquiryEvent) => void;
  'enquiry:updated': (event: EnquiryEvent) => void;
  'account:status': (event: AccountStatusEvent) => void;
}
