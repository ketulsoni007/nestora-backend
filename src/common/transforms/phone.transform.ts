import { Transform } from 'class-transformer';

/** An Indian mobile number: 10 digits starting with 6–9, after an optional +91 / 91 / 0. */
const INDIAN_MOBILE = /^(?:\+?91|0)?([6-9]\d{9})$/;

/**
 * Indian mobile numbers are stored as their 10 digits ("9876543210"), the way
 * sign-up has always sent them. "+91 98765-43210", "919876543210" and
 * "09876543210" all become "9876543210". Anything else is left as typed, so
 * the @IsPhoneNumber validator reports it; an empty value becomes undefined.
 */
export function toIndianMobile(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  const match = INDIAN_MOBILE.exec(trimmed.replace(/[\s\-().]/g, ''));
  return match ? match[1] : trimmed;
}

/** Reads the raw field (see form-data.transforms.ts for why) and normalises it. */
export const ToIndianMobile = () =>
  Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => toIndianMobile(obj[key]));

/**
 * Both ways the same number can be stored: older rows (seeded accounts) have
 * "+91…". Duplicate checks match either, so one number is never two accounts.
 */
export const phoneVariants = (mobile: string): string[] => [mobile, `+91${mobile}`];
