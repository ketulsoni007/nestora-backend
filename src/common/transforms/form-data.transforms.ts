import { Transform } from 'class-transformer';

/**
 * Parsers for multipart/form-data fields, where every value arrives as a
 * string. They read the RAW value (`obj[key]`), because the global
 * ValidationPipe uses enableImplicitConversion, which would otherwise turn
 * "false" into `true` before a @Transform sees it.
 *
 * Empty strings mean "no value": `undefined` on create. Use the *Nullable
 * variants for columns that can be cleared, so that "" becomes `null`.
 */

const raw = (obj: Record<string, unknown>, key: string) => obj[key];

function parseBoolean(value: unknown): unknown {
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  if (value === '' || value === undefined) return undefined;
  return value; // left as is, so @IsBoolean() reports it
}

function parseNumber(value: unknown, emptyAs: null | undefined): unknown {
  if (value === null || value === 'null') return emptyAs;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return emptyAs;
    const parsed = Number(trimmed);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
}

function parseString(value: unknown, emptyAs: null | undefined): unknown {
  if (value === null || value === 'null') return emptyAs;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? emptyAs : trimmed;
  }
  return value;
}

/**
 * Accepts the shapes a client may send for a list in multipart:
 * repeated fields (["a", "b"]), one field ("a"), a JSON array ('["a","b"]')
 * or comma separated ("a,b").
 */
function parseStringArray(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'string' ? v.trim() : v));
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return [];
    if (trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed) as unknown;
      } catch {
        return value;
      }
    }
    return trimmed.split(',').map((v) => v.trim()).filter(Boolean);
  }
  return value;
}

export const ToBoolean = () => Transform(({ obj, key }) => parseBoolean(raw(obj, key)));

export const ToNumber = () => Transform(({ obj, key }) => parseNumber(raw(obj, key), undefined));
export const ToNullableNumber = () => Transform(({ obj, key }) => parseNumber(raw(obj, key), null));

export const ToTrimmedString = () =>
  Transform(({ obj, key }) => parseString(raw(obj, key), undefined));
export const ToNullableString = () =>
  Transform(({ obj, key }) => parseString(raw(obj, key), null));

export const ToStringArray = () => Transform(({ obj, key }) => parseStringArray(raw(obj, key)));
