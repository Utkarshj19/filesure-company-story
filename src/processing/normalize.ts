import type {
  AmountUnit,
  FilingForm,
  FilingRecord,
  InvalidRecord,
  IssueCategory,
  RawFiling,
  ValidationIssue,
} from './types';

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

/** Limits that keep a typo from producing thousands of empty years or infinite totals. */
export const FIRST_YEAR = 1900;
export const LAST_YEAR = 2100;
const MAX_MAGNITUDE = 1e15;

const isAmount = (v: unknown) => isNumber(v) && Math.abs(v) <= MAX_MAGNITUDE;
const isTextList = (v: unknown) => Array.isArray(v) && v.every(isText);
const isUnit = (v: unknown) => typeof v === 'string' && Object.hasOwn(TO_LAKH, v);
const isYear = (v: unknown) => {
  const start = typeof v === 'string' ? financialYearStart(v) : null;
  return start !== null && start >= FIRST_YEAR && start <= LAST_YEAR;
};

type Rule = [field: string, accepts: (value: unknown) => boolean];

const FIELDS: Record<FilingForm, Rule[]> = {
  Incorporation: [['directors', isTextList], ['capital_inr', isAmount]],
  Accounts: [['financial_year', isYear], ['unit', isUnit], ['revenue', isAmount], ['profit', isAmount]],
  'Annual return': [['financial_year', isYear], ['shareholders', isAmount]],
  'Share allotment': [['shares', isAmount], ['raised_inr', isAmount]],
  'Loan registered': [['lender', isText], ['amount_inr', isAmount]],
  'Loan repaid': [['lender', isText], ['amount_inr', isAmount]],
  'Director joined': [['name', isText]],
  'Director left': [['name', isText]],
};

export const SUPPORTED_FORMS = Object.keys(FIELDS) as FilingForm[];

/** Returns every reason a record cannot be used; empty if it is well formed. */
function validate(record: Record<string, unknown>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (category: IssueCategory, detail: string) => issues.push({ category, detail });
  const check = ([field, accepts]: Rule) => {
    const value = record[field];
    if (value === undefined || value === null || value === '') add('missing-field', `missing "${field}"`);
    else if (!accepts(value)) add('invalid-value', `invalid "${field}"`);
  };

  check(['id', isText]);
  check(['form', isText]);
  const { filed, form } = record;
  if (filed === undefined || filed === null || filed === '') add('missing-field', 'missing "filed"');
  else if (typeof filed !== 'string' || parseFilingDate(filed) === null) {
    add('invalid-date', `unrecognised date ${JSON.stringify(filed)}`);
  }

  const supported = isText(form) && Object.hasOwn(FIELDS, form);
  if (isText(form) && !supported) add('unsupported-type', `unsupported filing type "${form}"`);
  const rules = supported ? FIELDS[form as FilingForm] : [];
  rules.forEach(check);

  // Optional on forms that don't belong to a year, but must be a real year if given.
  if (!rules.some(([field]) => field === 'financial_year') && record.financial_year != null) {
    check(['financial_year', isYear]);
  }
  return issues;
}

/** Validates and normalizes without mutating the input. */
export function normalizeRecords(input: unknown[]): { records: FilingRecord[]; invalidRecords: InvalidRecord[] } {
  const records: FilingRecord[] = [];
  const invalidRecords: InvalidRecord[] = [];

  input.forEach((entry, sourceIndex) => {
    const issues: ValidationIssue[] = isObject(entry)
      ? validate(entry)
      : [{ category: 'malformed-record', detail: 'record is not an object' }];
    if (issues.length) {
      const reason = issues.map((i) => i.detail).join('; ');
      invalidRecords.push({ sourceIndex, raw: structuredClone(entry), reason, issues });
      return;
    }
    const raw = structuredClone(entry) as RawFiling;
    raw.financial_year ??= null;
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
