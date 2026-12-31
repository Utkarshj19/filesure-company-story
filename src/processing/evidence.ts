/** What lies behind a finding: the rule, the comparison and the source records. */
import { UNUSUAL_FACTOR } from './anomalies';
import { amount } from './format';
import { financialYearStart, round } from './normalize';
import { evidenceRecords, reportedYears, revisionDifferences, type ReportedYear } from './profileViews';
import type { CompanyProfile, Finding, FindingType } from './types';

/** Validation errors are about the file; anomalies are about the business data. */
export type FindingCategory = 'validation-error' | 'anomaly' | 'handled-by-rule';

export const findingCategory = (finding: Finding): FindingCategory =>
  finding.type === 'invalid-record' ? 'validation-error' : finding.severity === 'verify' ? 'anomaly' : 'handled-by-rule';

export const FINDING_GUIDE: Record<FindingType, { title: string; rule: string; action: string }> = {
  'unusual-movement': {
    title: 'Unusual financial movement',
    rule: `Revenue at least ${UNUSUAL_FACTOR}x above or below both neighbouring years. With one neighbour, the pair is flagged. Only revenue triggers this rule.`,
    action: 'Compare with the signed financial statements and confirm the amounts and unit.',
  },
  'missing-year': {
    title: 'A financial year has no accounts',
    rule: 'A year between the first and last accounts years with no usable Accounts filing is left blank, never zero.',
    action: 'Check the registry to see whether accounts were filed and left out of this data, or not filed.',
  },
  'loan-chronology': {
    title: 'Loan repayment without an earlier registration',
    rule: 'A repayment with no registration filed on or before it, matched by loan reference, otherwise by lender and amount.',
    action: 'Obtain the loan documents and charge references to establish which facility was repaid.',
  },
  'duplicate-equivalent': {
    title: 'Duplicate record',
    rule: 'Same filing ID with the same content after normalising dates and amounts: counted once.',
    action: 'No action needed for the figures.',
  },
  'revised-accounts': {
    title: 'Revised accounts',
    rule: 'With several accounts for a year, the single filing marked "Revised" and filed no earlier than the others is used.',
    action: 'Ask why the figures were revised if the difference matters to you.',
  },
  'duplicate-conflict': {
    title: 'Conflicting records',
    rule: 'Same filing ID with different content: no version is used.',
    action: 'Confirm which version is correct.',
  },
  'unresolved-accounts': {
    title: 'Accounts could not be chosen',
    rule: 'Several accounts for a year need exactly one, latest filing marked "Revised"; a conflicting filing ID is never chosen.',
    action: 'Confirm which filing is current.',
  },
  'invalid-record': {
    title: 'Record not used',
    rule: 'A record with a missing or invalid required field, date or filing type is excluded and kept as written.',
    action: 'Correct the record at its source and upload the file again.',
  },
};

function movementSteps(profile: CompanyProfile, finding: Finding): string[] {
  const years = reportedYears(profile);
  const byStart = new Map(years.map((y) => [financialYearStart(y.financialYear)!, y]));
  const compare = (a: ReportedYear, b: ReportedYear) => {
    const [high, low] = a.revenueLakh >= b.revenueLakh ? [a, b] : [b, a];
    return `FY${high.financialYear} revenue ₹${amount(high.revenueLakh)} lakh ÷ FY${low.financialYear} ₹${amount(low.revenueLakh)} lakh = ${amount(round(high.revenueLakh / low.revenueLakh, 2))}x`;
  };
  const subjects = years.filter((y) => finding.financialYears.includes(y.financialYear));
  if (subjects.length === 2) return [compare(subjects[0]!, subjects[1]!)];
  return subjects.flatMap((subject) => {
    const start = financialYearStart(subject.financialYear)!;
    return [byStart.get(start - 1), byStart.get(start + 1)].flatMap((n) => (n ? [compare(subject, n)] : []));
  });
}

function steps(profile: CompanyProfile, finding: Finding): string[] {
  switch (finding.type) {
    case 'unusual-movement':
      return movementSteps(profile, finding);
    case 'missing-year': {
      const series = profile.financialSeries;
      return [
        `The series runs from FY${series[0]?.financialYear} to FY${series.at(-1)?.financialYear}.`,
        `Usable Accounts filings for FY${finding.financialYears[0]}: 0.`,
      ];
    }
    case 'revised-accounts':
      return revisionDifferences(profile)
        .filter((d) => finding.financialYears.includes(d.financialYear))
        .flatMap((d) =>
          (['revenue', 'profit'] as const).map(
            (key) =>
              `${key === 'revenue' ? 'Revenue' : 'Profit'}: ${d.originalId} ₹${amount(d[key].before)} lakh, ${d.preferredId} ₹${amount(d[key].after)} lakh, difference ₹${amount(d[key].absoluteLakh)} lakh`,
          ),
        );
    case 'duplicate-equivalent':
    case 'duplicate-conflict': {
      const group = profile.duplicates.find((d) => d.id === finding.filingIds[0]);
      if (!group) return [];
      return [
        `${group.occurrences.length} records share the ID ${group.id}.`,
        group.differingFields.length
          ? `Fields that differ: ${group.differingFields.join(', ')}.`
          : 'No field differs after normalising dates and amounts.',
      ];
    }
    default:
      return evidenceRecords(profile, finding).map(
        (r) => `${r.raw.id}: ${r.raw.form}, filed ${r.filedDate}${typeof r.raw.note === 'string' ? `, note "${r.raw.note}"` : ''}`,
      );
  }
}

export function explainFinding(profile: CompanyProfile, finding: Finding) {
  const invalid = profile.invalidRecords.find((r) => r.sourceIndex === finding.sourceIndex);
  return {
    category: findingCategory(finding),
    ...FINDING_GUIDE[finding.type],
    calculation: invalid ? invalid.issues.map((i) => i.detail) : steps(profile, finding),
    records: invalid ? [] : evidenceRecords(profile, finding),
    rejected: invalid ?? null,
  };
}
