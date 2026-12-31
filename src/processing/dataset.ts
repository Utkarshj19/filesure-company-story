/** Reads an uploaded file and reports on it before anything is analysed. */
import { resolveDuplicates } from './duplicates';
import { isObject, normalizeRecords } from './normalize';
import type { InvalidRecord, IssueCategory } from './types';

export const MAX_BYTES = 1_000_000;
export const MAX_RECORDS = 2000;

export interface DuplicateId {
  id: string;
  /** 1-based positions in the `filings` array. */
  positions: number[];
  treatment: string;
}

export interface ValidationReport {
  total: number;
  valid: number;
  rejected: InvalidRecord[];
  /** Number of rejected records with each kind of issue. One record can have several. */
  issueCounts: Record<IssueCategory, number>;
  duplicateIds: DuplicateId[];
}

export type ParsedDataset =
  | { ok: true; dataset: { company: string; filings: unknown[] }; report: ValidationReport }
  | { ok: false; error: string };

export function validationReport(filings: unknown[]): ValidationReport {
  const { records, invalidRecords } = normalizeRecords(filings);

  const issueCounts: Record<IssueCategory, number> = {
    'missing-field': 0,
    'invalid-value': 0,
    'invalid-date': 0,
    'unsupported-type': 0,
    'malformed-record': 0,
  };
  for (const { issues } of invalidRecords) {
    for (const category of new Set(issues.map((i) => i.category))) issueCounts[category]++;
  }

  // Count IDs over every record, so a rejected copy of an accepted filing is not overlooked.
  const positions = new Map<string, number[]>();
  filings.forEach((entry, index) => {
    if (isObject(entry) && typeof entry.id === 'string' && entry.id.trim()) {
      positions.set(entry.id, [...(positions.get(entry.id) ?? []), index + 1]);
    }
  });
  const groups = new Map(resolveDuplicates(records).duplicates.map((g) => [g.id, g]));
  const duplicateIds = [...positions]
    .filter(([, at]) => at.length > 1)
    .map(([id, at]) => {
      const group = groups.get(id);
      const usable = records.filter((r) => r.raw.id === id).length;
      let treatment = 'No copy is usable.';
      if (group?.kind === 'equivalent') treatment = 'Usable copies are equivalent and counted once.';
      else if (group) treatment = 'Usable copies conflict, so none is used.';
      else if (usable === 1) treatment = 'Only one copy is usable; it is used.';
      if (usable && usable < at.length) treatment += ' The other copies were rejected.';
      return { id, positions: at, treatment };
    });

  return { total: filings.length, valid: records.length, rejected: invalidRecords, issueCounts, duplicateIds };
}

export function parseDataset(text: string): ParsedDataset {
  const fail = (error: string): ParsedDataset => ({ ok: false, error });
  if (!text.trim()) return fail('The file is empty.');
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return fail(`The file is not valid JSON. ${error instanceof Error ? error.message : ''}`.trim());
  }
  if (!isObject(data)) return fail('The top level must be an object with "company" and "filings".');
  const { company, filings } = data;
  if (typeof company !== 'string' || !company.trim()) return fail('"company" must be a non-empty string.');
  if (!Array.isArray(filings)) return fail('"filings" must be an array.');
  if (!filings.length) return fail('"filings" is empty, so there is nothing to analyse.');
  if (filings.length > MAX_RECORDS) return fail(`"filings" has more than ${MAX_RECORDS} records.`);

  try {
    return { ok: true, dataset: { ...data, company, filings }, report: validationReport(filings) };
  } catch {
    return fail('The records could not be read. Check for unexpected nesting or values.');
  }
}
