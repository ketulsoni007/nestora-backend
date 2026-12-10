import { Injectable } from '@nestjs/common';

import type { EnquiryDto } from '../enquiries/dto/enquiry-response.dto.js';
import { ADMINS_ROOM, type AccountStatusEvent, type EnquiryEvent, userRoom } from './realtime.events.js';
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
