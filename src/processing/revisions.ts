import type { AccountsFiling, LogicalFiling, Revision, UnresolvedYear } from './types';

export type AccountsLogicalFiling = LogicalFiling & {
  raw: AccountsFiling;
  financials: { revenueLakh: number; profitLakh: number };
};

export const isAccounts = (filing: LogicalFiling): filing is AccountsLogicalFiling => filing.raw.form === 'Accounts';

const isMarkedRevised = (filing: LogicalFiling) => typeof filing.raw.note === 'string' && filing.raw.note.trim().toLowerCase() === 'revised';

/**
 * Picks one set of accounts per financial year. With several filings, exactly one must be
 * marked "Revised" and be filed no earlier than the rest. A later date alone is not enough.
 */
export function selectAccounts(filings: LogicalFiling[]) {
  const byYear = new Map<string, AccountsLogicalFiling[]>();
  for (const filing of filings.filter(isAccounts)) {
    const year = filing.raw.financial_year;
    byYear.set(year, [...(byYear.get(year) ?? []), filing]);
  }

  const selected = new Map<string, AccountsLogicalFiling>();
  const revisions: Revision[] = [];
  const unresolved: UnresolvedYear[] = [];

  for (const [financialYear, candidates] of byYear) {
    if (candidates.length === 1) {
      selected.set(financialYear, candidates[0]!);
      continue;
    }
    const revised = candidates.filter(isMarkedRevised);
    const preferred = revised.length === 1 ? revised[0]! : null;

    if (preferred && candidates.every((c) => c.filedDate <= preferred.filedDate)) {
      selected.set(financialYear, preferred);
      revisions.push({
        financialYear,
        preferredId: preferred.raw.id,
        supersededIds: candidates.filter((c) => c !== preferred).map((c) => c.raw.id),
      });
    } else {
      unresolved.push({
        financialYear,
        filingIds: candidates.map((c) => c.raw.id),
        reason: 'several accounts filings with no single, latest revision',
      });
    }
  }

  return { selected, revisions, unresolved };
}
