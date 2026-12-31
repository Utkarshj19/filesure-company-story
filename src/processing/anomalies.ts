import type { FinancialYearEntry, Finding, LoanFiling, LogicalFiling } from './types';

/** A tenfold gap is the size a unit or decimal-point slip would produce; ordinary growth rarely is. */
export const UNUSUAL_FACTOR = 10;

type Reported = Extract<FinancialYearEntry, { status: 'reported' }>;

export function findMissingYears(series: FinancialYearEntry[]): Finding[] {
  return series
    .filter((entry) => entry.status === 'missing')
    .map(({ financialYear }) => ({
      type: 'missing-year',
      severity: 'verify',
      message: `No Accounts filing for FY${financialYear} in the supplied data.`,
      filingIds: [],
      financialYears: [financialYear],
    }));
}

/** 1 if a is at least tenfold b, -1 if at most a tenth, otherwise 0. */
function gap(a: Reported, b: Reported): -1 | 0 | 1 {
  if (a.revenueLakh <= 0 || b.revenueLakh <= 0) return 0;
  if (a.revenueLakh / b.revenueLakh >= UNUSUAL_FACTOR) return 1;
  if (b.revenueLakh / a.revenueLakh >= UNUSUAL_FACTOR) return -1;
  return 0;
}

const reportedAt = (series: FinancialYearEntry[], index: number): Reported | null => {
  const entry = series[index];
  return entry?.status === 'reported' ? entry : null;
};

const movement = (subjects: Reported[], message: string): Finding => ({
  type: 'unusual-movement',
  severity: 'verify',
  message,
  filingIds: subjects.map((s) => s.sourceFilingId),
  financialYears: subjects.map((s) => s.financialYear),
});

export function findUnusualMovements(series: FinancialYearEntry[]): Finding[] {
  const findings: Finding[] = [];
  const isolated = new Set<number>();

  // Pass 1: a year far from both neighbours in the same direction is the outlier itself.
  series.forEach((_, i) => {
    const [before, current, after] = [reportedAt(series, i - 1), reportedAt(series, i), reportedAt(series, i + 1)];
    if (!before || !current || !after) return;
    const direction = gap(current, before);
    if (direction === 0 || gap(current, after) !== direction) return;
    isolated.add(i);
    findings.push(
      movement(
        [current],
        `FY${current.financialYear} revenue (₹${current.revenueLakh} lakh) is at least ${UNUSUAL_FACTOR}x ` +
          `${direction === 1 ? 'above' : 'below'} both FY${before.financialYear} and FY${after.financialYear}. ` +
          `Margins: ${[before, current, after].map((y) => (y.marginPercent === null ? 'n/a' : `${y.marginPercent}%`)).join(', ')}. ` +
          `Verify the reported amount and unit; values are kept as filed.`,
      ),
    );
  });

  // Pass 2: remaining adjacent pairs, where the data cannot say which side is wrong.
  series.forEach((_, i) => {
    const [before, current] = [reportedAt(series, i - 1), reportedAt(series, i)];
    if (!before || !current || isolated.has(i) || isolated.has(i - 1) || gap(current, before) === 0) return;
    findings.push(
      movement(
        [before, current],
        `Revenue differs by at least ${UNUSUAL_FACTOR}x between FY${before.financialYear} and ` +
          `FY${current.financialYear}. Verify both filings.`,
      ),
    );
  });

  return findings;
}

/** Returns a copy of the series with flagged years, and comparisons against them, marked. */
export function markFlaggedYears(series: FinancialYearEntry[], findings: Finding[]): FinancialYearEntry[] {
  const flagged = new Set(findings.flatMap((f) => f.financialYears));
  return series.map((entry) => {
    if (entry.status !== 'reported') return entry;
    const yoy = entry.yoy.available
      ? {
          ...entry.yoy,
          involvesFlaggedValue: flagged.has(entry.financialYear) || flagged.has(entry.yoy.comparedWith),
        }
      : entry.yoy;
    return { ...entry, needsVerification: flagged.has(entry.financialYear), yoy };
  });
}

type Loan = LogicalFiling & { raw: LoanFiling };

const isLoan = (f: LogicalFiling): f is Loan => f.raw.form === 'Loan registered' || f.raw.form === 'Loan repaid';

/** Flags repayments that have no matching registration filed on or before them. */
export function findLoanChronology(filings: LogicalFiling[]): Finding[] {
  const loans = filings.filter(isLoan);

  return loans
    .filter((loan) => loan.raw.form === 'Loan repaid')
    .flatMap((repaid): Finding[] => {
      const { loan_reference: reference, lender, amount_inr: amount } = repaid.raw;
      const matches = loans.filter(
        (l) =>
          l.raw.form === 'Loan registered' &&
          (reference && l.raw.loan_reference
            ? l.raw.loan_reference === reference
            : l.raw.lender === lender && l.raw.amount_inr === amount),
      );
      if (matches.some((m) => m.filedDate <= repaid.filedDate)) return [];

      const later = matches.map((m) => `${m.raw.id} (filed ${m.filedDate})`).join(', ');
      return [
        {
          type: 'loan-chronology',
          severity: 'verify',
          message:
            `${repaid.raw.id} reports a repayment to ${lender} (filed ${repaid.filedDate}) with no matching ` +
            `registration filed on or before that date.` +
            (later
              ? ` ${later} has the same lender and amount but was filed later; the data does not establish ` +
                `that they are the same loan.`
              : ''),
          filingIds: [repaid.raw.id, ...matches.map((m) => m.raw.id)],
          financialYears: [],
        },
      ];
    });
}
