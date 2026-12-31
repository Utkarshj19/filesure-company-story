import { financialYearLabel, financialYearStart, round } from './normalize';
import type { AccountsLogicalFiling } from './revisions';
import type { Change, FinancialYearEntry, UnresolvedYear, YearOverYear } from './types';

export function profitMargin(revenueLakh: number, profitLakh: number): number | null {
  return revenueLakh > 0 ? round((profitLakh / revenueLakh) * 100, 2) : null;
}

export function change(previous: number, current: number): Change {
  return {
    absoluteLakh: round(current - previous),
    percent: previous > 0 ? round(((current - previous) / previous) * 100, 2) : null,
  };
}

/** One entry for every year from first to last, with gaps kept as explicit null entries. */
export function buildSeries(
  selected: Map<string, AccountsLogicalFiling>,
  revisedYears: Set<string>,
  unresolved: UnresolvedYear[],
): FinancialYearEntry[] {
  const unresolvedYears = new Set(unresolved.map((u) => u.financialYear));
  const starts = [...selected.keys(), ...unresolvedYears].map((label) => financialYearStart(label)!);
  if (!starts.length) return [];

  const series: FinancialYearEntry[] = [];
  for (let start = Math.min(...starts); start <= Math.max(...starts); start++) {
    const financialYear = financialYearLabel(start);
    const filing = selected.get(financialYear);
    if (!filing) {
      series.push({
        financialYear,
        status: unresolvedYears.has(financialYear) ? 'unresolved' : 'missing',
        revenueLakh: null,
        profitLakh: null,
      });
      continue;
    }

    const { revenueLakh, profitLakh } = filing.financials;
    // The series is continuous, so the previous entry is always the previous financial year.
    const previous = series.at(-1);
    let yoy: YearOverYear;
    if (!previous) yoy = { available: false, reason: 'no-prior-year' };
    else if (previous.status !== 'reported') yoy = { available: false, reason: 'prior-year-unavailable' };
    else {
      yoy = {
        available: true,
        comparedWith: previous.financialYear,
        revenue: change(previous.revenueLakh, revenueLakh),
        profit: change(previous.profitLakh, profitLakh),
        involvesFlaggedValue: false,
      };
    }

    series.push({
      financialYear,
      status: 'reported',
      sourceFilingId: filing.raw.id,
      revenueLakh,
      profitLakh,
      marginPercent: profitMargin(revenueLakh, profitLakh),
      revised: revisedYears.has(financialYear),
      needsVerification: false,
      yoy,
    });
  }
  return series;
}
