import { Injectable } from '@nestjs/common';

import type { EnquiryDto } from '../enquiries/dto/enquiry-response.dto.js';
import type { MessageDto } from '../enquiries/dto/message-response.dto.js';
import {
  ADMINS_ROOM,
  type AccountStatusEvent,
  type EnquiryClearedEvent,
  type EnquiryEvent,
  type EnquiryReadEvent,
  type MessageHiddenEvent,
  type NotificationEvent,
  type NotificationReadEvent,
  userRoom,
} from './realtime.events.js';

/** One message as each recipient should see it (edit/delete rights and moderation differ). */
export interface MessageViews {
  buyer: MessageDto;
  agent: MessageDto;
  admin: MessageDto;
}

type Participants = { userId: string; agentId: string };
import { RealtimeGateway } from './realtime.gateway.js';

/**
 * What the rest of the backend calls to push live updates. Fire-and-forget:
 * a failed push never fails the request that caused it, and the app also
 * refreshes on focus, so nothing is lost if a socket is down.
 */
@Injectable()
export class RealtimeService {
  constructor(private readonly gateway: RealtimeGateway) {}

  /** New enquiry: the listing's agent and the admins. */
  enquiryCreated(enquiry: EnquiryDto, actorId: string) {
    this.safely(() =>
      this.gateway.server
        .to([userRoom(enquiry.agent.id), ADMINS_ROOM])
        .emit('enquiry:created', toEnquiryEvent(enquiry, actorId)),
    );
  }

  /** Reply, status change or withdrawal: the buyer, the agent and the admins. */
  enquiryUpdated(enquiry: EnquiryDto, actorId: string) {
    this.safely(() =>
      this.gateway.server
        .to([userRoom(enquiry.user.id), userRoom(enquiry.agent.id), ADMINS_ROOM])
        .emit('enquiry:updated', toEnquiryEvent(enquiry, actorId)),
    );
  }

  /** New message, edit, or delete for everyone: both participants and the admins. */
  message(type: 'message:new' | 'message:updated', thread: Participants, views: MessageViews, actorId: string) {
    this.safely(() => {
      const enquiryId = views.buyer.enquiryId;
      const server = this.gateway.server;
      server.to(userRoom(thread.userId)).emit(type, { enquiryId, message: views.buyer, actorId });
      server.to(userRoom(thread.agentId)).emit(type, { enquiryId, message: views.agent, actorId });
      server.to(ADMINS_ROOM).emit(type, { enquiryId, message: views.admin, actorId });
    });
  }

  /** "Delete for me": the person's other devices. */
  messageHidden(userId: string, event: MessageHiddenEvent) {
    this.safely(() => this.gateway.server.to(userRoom(userId)).emit('message:hidden', event));
  }

  /** Read receipt: both participants (the other side shows "seen"). */
  enquiryRead(thread: Participants, event: EnquiryReadEvent) {
    this.safely(() =>
      this.gateway.server
        .to([userRoom(thread.userId), userRoom(thread.agentId)])
        .emit('enquiry:read', event),
    );
  }

  /** "Delete chat": the person's other devices. */
  enquiryCleared(userId: string, event: EnquiryClearedEvent) {
    this.safely(() => this.gateway.server.to(userRoom(userId)).emit('enquiry:cleared', event));
  }

  notificationCreated(userId: string, event: NotificationEvent) {
    this.safely(() => this.gateway.server.to(userRoom(userId)).emit('notification:new', event));
  }

  notificationsRead(userId: string, event: NotificationReadEvent) {
    this.safely(() => this.gateway.server.to(userRoom(userId)).emit('notification:read', event));
  }

  /** True if the chat is open on one of the user's devices (false if the gateway is down). */
  async isViewingChat(userId: string, enquiryId: string): Promise<boolean> {
    try {
      return await this.gateway.isViewingChat(userId, enquiryId);
    } catch {
      return false;
    }
  }

  /** Blocked / deactivated: tell the user's devices, then drop their sockets. */
  accountStatusChanged(userId: string, event: AccountStatusEvent) {
    this.safely(() => {
      const room = this.gateway.server.to(userRoom(userId));
      room.emit('account:status', event);
      // Give the message a moment to arrive before cutting the connection.
      setTimeout(() => this.gateway.server.in(userRoom(userId)).disconnectSockets(true), 500);
    });
  }

  private safely(push: () => void) {
    try {
      push();
    } catch {
      // The gateway may not be up yet (e.g. in tests); live updates are best effort.
    }
  }
}

function toEnquiryEvent(enquiry: EnquiryDto, actorId: string): EnquiryEvent {
  return {
    id: enquiry.id,
    status: enquiry.status,
    propertyId: enquiry.property.id,
    propertyTitle: enquiry.property.title,
    userId: enquiry.user.id,
    userName: enquiry.user.fullName,
    agentId: enquiry.agent.id,
    agentName: enquiry.agent.fullName,
    hasReply: !!enquiry.reply,
    actorId,
  };
}
