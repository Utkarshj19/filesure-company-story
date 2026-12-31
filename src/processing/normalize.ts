import type { AmountUnit, FilingRecord, InvalidRecord, RawFiling } from './types';

const TO_LAKH: Record<AmountUnit, (value: number) => number> = {
  rupees: (value) => value / 100_000,
  lakhs: (value) => value,
  crores: (value) => value * 100,
};

/** Removes floating-point noise such as 637.9999999999999. */
export const round = (value: number, places = 6): number => Number(value.toFixed(places));

export function toLakh(value: number, unit: AmountUnit): number {
  return round(TO_LAKH[unit](value));
}

/** Accepts YYYY-MM-DD or DD/MM/YYYY and returns ISO, or null if malformed or impossible. */
export function parseFilingDate(input: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input);
  const parts = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : null;
  if (!parts) return null;

  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date silently rolls 31/02 into March, so check the round trip.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return parts.join('-');
}

/** "2021-22" -> 2021. Returns null unless the two halves are consecutive. */
export function financialYearStart(label: string): number | null {
  const match = /^(\d{4})-(\d{2})$/.exec(label);
  if (!match) return null;
  const start = Number(match[1]);
  return (start + 1) % 100 === Number(match[2]) ? start : null;
}

export const financialYearLabel = (start: number): string =>
  `${start}-${String((start + 1) % 100).padStart(2, '0')}`;

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Returns why a record cannot be used, or null if it is well formed. */
function validate(record: Record<string, unknown>): string | null {
  const needText = (...keys: string[]) => keys.find((key) => !isText(record[key]));
  const needNumber = (...keys: string[]) => keys.find((key) => !isNumber(record[key]));
  const bad = (key: string | undefined) => (key ? `missing or invalid "${key}"` : null);

  if (needText('id', 'form', 'filed')) return bad(needText('id', 'form', 'filed'));
  if (parseFilingDate(record.filed as string) === null) return `unrecognised date "${record.filed}"`;
  const year = record.financial_year;
  if (year !== null && !(isText(year) && financialYearStart(year) !== null)) return 'invalid "financial_year"';

  switch (record.form) {
    case 'Incorporation':
      if (!Array.isArray(record.directors) || !record.directors.every(isText)) return bad('directors');
      return bad(needNumber('capital_inr'));
    case 'Accounts':
      if (!isText(year)) return bad('financial_year');
      if (!isText(record.unit) || !Object.hasOwn(TO_LAKH, record.unit)) return bad('unit');
      return bad(needNumber('revenue', 'profit'));
    case 'Annual return':
      return isText(year) ? bad(needNumber('shareholders')) : bad('financial_year');
    case 'Share allotment':
      return bad(needNumber('shares', 'raised_inr'));
    case 'Loan registered':
    case 'Loan repaid':
      return bad(needText('lender')) ?? bad(needNumber('amount_inr'));
    case 'Director joined':
    case 'Director left':
      return bad(needText('name'));
    default:
      return `unknown form "${record.form}"`;
  }
}

/** Validates and normalizes without mutating the input. */
export function normalizeRecords(input: unknown[]): { records: FilingRecord[]; invalidRecords: InvalidRecord[] } {
  const records: FilingRecord[] = [];
  const invalidRecords: InvalidRecord[] = [];

  input.forEach((entry, sourceIndex) => {
    const reason = isObject(entry) ? validate(entry) : 'record is not an object';
    if (reason) {
      invalidRecords.push({ sourceIndex, raw: structuredClone(entry), reason });
      return;
    }
    const raw = structuredClone(entry) as RawFiling;
    records.push({
      sourceIndex,
      raw,
      filedDate: parseFilingDate(raw.filed)!,
      financials:
        raw.form === 'Accounts'
          ? { revenueLakh: toLakh(raw.revenue, raw.unit), profitLakh: toLakh(raw.profit, raw.unit) }
          : null,
    });
  });

  return { records, invalidRecords };
}
