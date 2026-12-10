import { Prisma } from '../../generated/prisma/client.js';
import { formatReferenceCode } from './properties.constants.js';
import type { PropertyDetailDto, PropertyListItemDto } from './dto/property-response.dto.js';

// What a list card needs: only the cover image and a count of all images.
export const propertyListSelect = {
  id: true,
  referenceNumber: true,
  title: true,
  purpose: true,
  propertyType: true,
  price: true,
  rentPeriod: true,
  priceNegotiable: true,
  bedrooms: true,
  bathrooms: true,
  carpetArea: true,
  builtUpArea: true,
  areaUnit: true,
  furnishing: true,
  locality: true,
  city: true,
  state: true,
  status: true,
  visibility: true,
  rejectionReason: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  agent: { select: { id: true, fullName: true, agencyName: true, avatarUrl: true } },
  images: {
    select: { imageUrl: true },
    orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
    take: 1,
  },
  _count: { select: { images: true } },
} satisfies Prisma.PropertySelect;

export const propertyDetailInclude = {
  agent: {
    select: {
      id: true,
      fullName: true,
      agencyName: true,
      avatarUrl: true,
      email: true,
      phone: true,
    },
  },
  reviewedBy: { select: { id: true, fullName: true } },
  images: {
    select: { id: true, imageUrl: true, isCover: true, sortOrder: true },
    orderBy: { sortOrder: 'asc' },
  },
  amenities: {
    select: { amenity: { select: { id: true, name: true, imageUrl: true } } },
    orderBy: { amenity: { sortOrder: 'asc' } },
  },
} satisfies Prisma.PropertyInclude;

type ListRow = Prisma.PropertyGetPayload<{ select: typeof propertyListSelect }>;
type DetailRow = Prisma.PropertyGetPayload<{ include: typeof propertyDetailInclude }>;

const toNumber = (value: Prisma.Decimal) => value.toNumber();
const toNumberOrNull = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());

export function toPropertyListItem(row: ListRow, isSaved = false): PropertyListItemDto {
  const { referenceNumber, images, _count, price, carpetArea, builtUpArea, ...rest } = row;

  return {
    ...rest,
    referenceCode: formatReferenceCode(referenceNumber),
    price: toNumber(price),
    carpetArea: toNumberOrNull(carpetArea),
    builtUpArea: toNumberOrNull(builtUpArea),
    coverImageUrl: images[0]?.imageUrl ?? null,
    imageCount: _count.images,
    isSaved,
  };
}

export function toPropertyDetail(row: DetailRow, isSaved = false): PropertyDetailDto {
  const {
    referenceNumber,
    images,
    amenities,
    price,
    carpetArea,
    builtUpArea,
    securityDeposit,
    maintenanceCharges,
    availableFrom,
    // Internal columns not sent to clients
    agentId: _agentId,
    reviewedById: _reviewedById,
    deletedAt: _deletedAt,
    ...rest
  } = row;

  const cover = images.find((image) => image.isCover) ?? images[0];

  return {
    ...rest,
    referenceCode: formatReferenceCode(referenceNumber),
    price: toNumber(price),
    carpetArea: toNumberOrNull(carpetArea),
    builtUpArea: toNumberOrNull(builtUpArea),
    securityDeposit: toNumberOrNull(securityDeposit),
    maintenanceCharges: toNumberOrNull(maintenanceCharges),
    // DATE column: send as YYYY-MM-DD so time zones can't shift the day.
    availableFrom: availableFrom ? availableFrom.toISOString().slice(0, 10) : null,
    images,
    amenities: amenities.map(({ amenity }) => amenity),
    coverImageUrl: cover?.imageUrl ?? null,
    imageCount: images.length,
    isSaved,
  };
}
