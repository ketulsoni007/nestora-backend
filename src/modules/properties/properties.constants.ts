export const PROPERTY_IMAGES_BUCKET = 'property-images';

/** Max images per property (kept low to save Supabase storage). */
export const MAX_PROPERTY_IMAGES = 5;

/** Reference codes look like NST-00042. */
export const REFERENCE_PREFIX = 'NST';

export const formatReferenceCode = (referenceNumber: number) =>
  `${REFERENCE_PREFIX}-${String(referenceNumber).padStart(5, '0')}`;

/** "NST-00042", "nst42", "42" → 42; anything else → null. */
export function parseReferenceCode(text: string): number | null {
  const match = /^(?:nst-?)?0*(\d{1,9})$/i.exec(text.trim());
  return match ? Number(match[1]) : null;
}

/** All 28 states and 8 union territories, as shown in the app's dropdown. */
export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

/**
 * Tidies a typed place name so filters match: trims, collapses spaces and
 * capitalises each word ("  new   delhi " → "New Delhi").
 */
export function normalizePlaceName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}
