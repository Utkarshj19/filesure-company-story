import { findLoanChronology, findMissingYears, findUnusualMovements, markFlaggedYears } from './anomalies';
import { resolveDuplicates } from './duplicates';
import { buildSeries } from './financials';
import { isObject, normalizeRecords } from './normalize';
import { selectAccounts } from './revisions';
import type { CompanyProfile, DuplicateGroup, Finding, InvalidRecord, Revision, UnresolvedYear } from './types';

const invalidFinding = ({ sourceIndex, reason }: InvalidRecord): Finding => ({
  type: 'invalid-record',
  severity: 'verify',
  message: `Record at position ${sourceIndex + 1} was not used: ${reason}.`,
  filingIds: [],
  financialYears: [],
  sourceIndex,
});

const duplicateFinding = ({ id, kind, occurrences, differingFields }: DuplicateGroup): Finding => ({
  type: kind === 'equivalent' ? 'duplicate-equivalent' : 'duplicate-conflict',
  severity: kind === 'equivalent' ? 'info' : 'verify',
  message:
    kind === 'equivalent'
      ? `${id} appears ${occurrences.length} times with equivalent content; counted once.`
      : `${id} has conflicting versions (${differingFields.join(', ')}); none is used.`,
  filingIds: [id],
  financialYears: [...new Set(occurrences.flatMap((o) => o.raw.financial_year ?? []))],
});

const revisionFinding = ({ financialYear, preferredId, supersededIds }: Revision): Finding => ({
  type: 'revised-accounts',
  severity: 'info',
  message: `FY${financialYear} uses revised filing ${preferredId}; ${supersededIds.join(', ')} is retained.`,
  filingIds: [preferredId, ...supersededIds],
  financialYears: [financialYear],
});

const unresolvedFinding = ({ financialYear, filingIds, reason }: UnresolvedYear): Finding => ({
  type: 'unresolved-accounts',
  severity: 'verify',
  message: `FY${financialYear} is left out: ${reason}.`,
  filingIds,
  financialYears: [financialYear],
});

/** Single entry point. Deterministic, and never mutates its input. */
export function processFilings(dataset: unknown): CompanyProfile {
  if (!isObject(dataset) || typeof dataset.company !== 'string' || !Array.isArray(dataset.filings)) {
    throw new Error('Dataset must have a "company" string and a "filings" array.');
  }

  const { records, invalidRecords } = normalizeRecords(dataset.filings);
  const { filings, duplicates } = resolveDuplicates(records);
  const { selected, revisions, unresolved } = selectAccounts(filings);

  // A year whose only accounts are in an ID conflict is unresolved, not missing.
  for (const group of duplicates.filter((d) => d.kind === 'conflicting')) {
    for (const { raw } of group.occurrences) {
      if (raw.form !== 'Accounts') continue;
      const year = raw.financial_year;
      if (selected.has(year) || unresolved.some((u) => u.financialYear === year)) continue;
      unresolved.push({ financialYear: year, filingIds: [group.id], reason: 'conflicting versions of one filing ID' });
    }
  }

  const series = buildSeries(selected, new Set(revisions.map((r) => r.financialYear)), unresolved);
  const movements = findUnusualMovements(series);

  return {
    company: dataset.company,
    dataNote: typeof dataset.note === 'string' ? dataset.note : null,
    counts: {
      rawRecords: dataset.filings.length,
      distinctIds: new Set(records.map((r) => r.raw.id)).size,
      accountsRecords: records.filter((r) => r.raw.form === 'Accounts').length,
      filingTypes: new Set(records.map((r) => r.raw.form)).size,
    },
    records,
    invalidRecords,
    filings,
    duplicates,
    revisions,
    financialSeries: markFlaggedYears(series, movements),
    findings: [
      ...invalidRecords.map(invalidFinding),
      ...duplicates.map(duplicateFinding),
      ...revisions.map(revisionFinding),
      ...unresolved.map(unresolvedFinding),
      // Say so when the gap may be our own rejection rather than an absent filing.
      ...findMissingYears(series).map((finding) =>
        invalidRecords.some(
          ({ raw }) => isObject(raw) && raw.form === 'Accounts' && raw.financial_year === finding.financialYears[0],
        )
          ? {
              ...finding,
              message: `No usable Accounts filing for FY${finding.financialYears[0]}: a record for that year was rejected in validation.`,
            }
          : finding,
      ),
      ...movements,
      ...findLoanChronology(filings),
    ],
  };
}
