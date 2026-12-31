import type { DuplicateGroup, FilingRecord, LogicalFiling } from './types';

/** The values that must agree: dates as ISO and amounts in lakh, so formatting differences don't count. */
function comparable(record: FilingRecord): Record<string, unknown> {
  const fields: Record<string, unknown> = { ...record.raw, filed: record.filedDate };
  if (record.financials) {
    delete fields.unit;
    delete fields.revenue;
    delete fields.profit;
    Object.assign(fields, record.financials);
  }
  return fields;
}

function differingFields(records: FilingRecord[]): string[] {
  const all = records.map(comparable);
  const keys = [...new Set(all.flatMap((fields) => Object.keys(fields)))];
  return keys.filter((key) => new Set(all.map((fields) => JSON.stringify(fields[key]))).size > 1);
}

/**
 * Groups occurrences by ID. Equivalent groups collapse into one logical filing;
 * conflicting groups are reported and left out, so neither version is silently chosen.
 */
export function resolveDuplicates(records: FilingRecord[]) {
  const groups = new Map<string, FilingRecord[]>();
  for (const record of records) {
    groups.set(record.raw.id, [...(groups.get(record.raw.id) ?? []), record]);
  }

  const filings: LogicalFiling[] = [];
  const duplicates: DuplicateGroup[] = [];

  for (const [id, occurrences] of groups) {
    const differences = differingFields(occurrences);
    if (occurrences.length > 1) {
      duplicates.push({
        id,
        kind: differences.length ? 'conflicting' : 'equivalent',
        occurrences,
        differingFields: differences,
      });
    }
    if (!differences.length) {
      filings.push({ ...occurrences[0]!, sourceIndexes: occurrences.map((o) => o.sourceIndex) });
    }
  }

  filings.sort((a, b) => a.filedDate.localeCompare(b.filedDate) || a.sourceIndex - b.sourceIndex);
  return { filings, duplicates };
}
