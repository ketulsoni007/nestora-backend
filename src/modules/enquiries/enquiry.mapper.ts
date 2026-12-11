import type { Prisma } from '../../generated/prisma/client.js';
import { formatReferenceCode } from '../properties/properties.constants.js';
import type { EnquiryDto } from './dto/enquiry-response.dto.js';
import type { ViewerSide } from './enquiry-access.js';
import { hiddenFilterFor, previewSelect, toPreview } from './message.mapper.js';

const person = { id: true, fullName: true, avatarUrl: true, email: true, phone: true } as const;

/** Select for one viewer: the last-message preview skips what they hid with "delete for me". */
export const enquirySelectFor = (side: ViewerSide) =>
  ({
    id: true,
    status: true,
    message: true,
    contactPhone: true,
    preferredContactMethod: true,
    visitDate: true,
    reply: true,
    repliedAt: true,
    closedAt: true,
    phoneShared: true,
    lastMessageAt: true,
    buyerLastReadAt: true,
    agentLastReadAt: true,
    buyerClearedAt: true,
    agentClearedAt: true,
    createdAt: true,
    updatedAt: true,
    user: { select: person },
    agent: { select: { ...person, agencyName: true } },
    property: {
      select: {
        id: true,
        referenceNumber: true,
        title: true,
        purpose: true,
        propertyType: true,
        price: true,
        rentPeriod: true,
        locality: true,
        city: true,
        status: true,
        images: {
          select: { imageUrl: true },
          orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
          take: 1,
        },
      },
    },
    messages: {
      where: hiddenFilterFor(side),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 1,
      select: previewSelect,
    },
  }) satisfies Prisma.EnquirySelect;

export type EnquiryRow = Prisma.EnquiryGetPayload<{ select: ReturnType<typeof enquirySelectFor> }>;

export function toEnquiry(row: EnquiryRow, side: ViewerSide, unreadCount = 0): EnquiryDto {
  const {
    property,
    visitDate,
    messages,
    buyerClearedAt,
    agentClearedAt,
    user,
    contactPhone,
    ...rest
  } = row;
  const { referenceNumber, images, price, ...propertyRest } = property;

  // The buyer decides whether the agent sees their contact details. Admins always do.
  const hideContact = side === 'agent' && !row.phoneShared;

  // A cleared chat ("Delete chat") shows no preview older than the clear.
  const clearedAt = side === 'buyer' ? buyerClearedAt : side === 'agent' ? agentClearedAt : null;
  const last = messages[0];
  const lastVisible = last && (!clearedAt || last.createdAt > clearedAt) ? last : null;

  return {
    ...rest,
    contactPhone: hideContact ? null : contactPhone,
    user: hideContact ? { ...user, email: null, phone: null } : user,
    // DATE column: send as YYYY-MM-DD so time zones can't shift the day.
    visitDate: visitDate ? visitDate.toISOString().slice(0, 10) : null,
    lastMessage: lastVisible ? toPreview(lastVisible, side) : null,
    unreadCount,
    property: {
      ...propertyRest,
      referenceCode: formatReferenceCode(referenceNumber),
      price: price.toNumber(),
      coverImageUrl: images[0]?.imageUrl ?? null,
    },
  };
}
