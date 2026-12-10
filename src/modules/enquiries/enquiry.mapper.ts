import type { Prisma } from '../../generated/prisma/client.js';
import { formatReferenceCode } from '../properties/properties.constants.js';
import type { EnquiryDto } from './dto/enquiry-response.dto.js';

const person = { id: true, fullName: true, avatarUrl: true, email: true, phone: true } as const;

export const enquirySelect = {
  id: true,
  status: true,
  message: true,
  contactPhone: true,
  preferredContactMethod: true,
  visitDate: true,
  reply: true,
  repliedAt: true,
  closedAt: true,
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
} satisfies Prisma.EnquirySelect;

type EnquiryRow = Prisma.EnquiryGetPayload<{ select: typeof enquirySelect }>;

export function toEnquiry(row: EnquiryRow): EnquiryDto {
  const { property, visitDate, ...rest } = row;
  const { referenceNumber, images, price, ...propertyRest } = property;

  return {
    ...rest,
    // DATE column: send as YYYY-MM-DD so time zones can't shift the day.
    visitDate: visitDate ? visitDate.toISOString().slice(0, 10) : null,
    property: {
      ...propertyRest,
      referenceCode: formatReferenceCode(referenceNumber),
      price: price.toNumber(),
      coverImageUrl: images[0]?.imageUrl ?? null,
    },
  };
}
