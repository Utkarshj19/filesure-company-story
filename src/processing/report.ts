/** The processed analysis as a separate download. The source file is never touched. */
import { explainFinding } from './evidence';
import type { CompanyProfile } from './types';

export function analysisReport(profile: CompanyProfile, sourceName: string) {
  return {
    company: profile.company,
    sourceFile: sourceName,
    amountUnit: 'INR lakh',
    disclaimer: 'Derived from the supplied filings only. Not verification, legal or financial advice.',
    counts: { ...profile.counts, rejectedRecords: profile.invalidRecords.length },
    financialSummary: profile.financialSeries,
    filings: profile.filings.map((f) => ({
      id: f.raw.id,
      form: f.raw.form,
      filed: f.filedDate,
      financialYear: f.raw.financial_year,
      sourcePositions: f.sourceIndexes.map((i) => i + 1),
    })),
    findings: profile.findings.map((finding) => {
      const { category, title, rule, action, calculation, records } = explainFinding(profile, finding);
      return {
        category,
        type: finding.type,
        title,
        message: finding.message,
        filingIds: finding.filingIds,
        financialYears: finding.financialYears,
        rule,
        calculation,
        suggestedAction: action,
        sourcePositions: records.map((r) => r.sourceIndex + 1),
      };
    }),
    rejectedRecords: profile.invalidRecords.map((r) => ({
      position: r.sourceIndex + 1,
      issues: r.issues,
      record: r.raw,
    })),
  };
}

const COLUMNS = [
  'section', 'company', 'financial_year', 'filing_id', 'form', 'filed', 'status', 'revenue_lakh',
  'profit_lakh', 'margin_percent', 'category', 'detail', 'calculation', 'suggested_action',
] as const;

type Row = Partial<Record<(typeof COLUMNS)[number], string | number | null>>;

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  // Spreadsheets run text starting with these as a formula; uploaded text is untrusted.
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** One flat table; the `section` column says what each row is. */
export function analysisCsv(profile: CompanyProfile, sourceName: string): string {
  const report = analysisReport(profile, sourceName);
  const rows: Row[] = [
    ...report.financialSummary.map((y): Row => ({
      section: 'financial_year',
      financial_year: y.financialYear,
      status: y.status,
      ...(y.status === 'reported' && {
        filing_id: y.sourceFilingId,
        revenue_lakh: y.revenueLakh,
        profit_lakh: y.profitLakh,
        margin_percent: y.marginPercent,
        detail: y.needsVerification ? 'Needs verification' : '',
      }),
    })),
    ...report.filings.map((f): Row => ({
      section: 'filing',
      filing_id: f.id,
      form: f.form,
      filed: f.filed,
      financial_year: f.financialYear,
    })),
    ...report.findings.map((f): Row => ({
      section: 'finding',
      category: f.category,
      status: f.type,
      filing_id: f.filingIds.join('; '),
      financial_year: f.financialYears.join('; '),
      detail: f.message,
      calculation: f.calculation.join('; '),
      suggested_action: f.suggestedAction,
    })),
    ...report.rejectedRecords.map((r): Row => ({
      section: 'rejected_record',
      category: 'validation-error',
      detail: `Position ${r.position}: ${r.issues.map((i) => i.detail).join('; ')}`,
      calculation: JSON.stringify(r.record),
    })),
  ];
  return [
    COLUMNS.join(','),
    ...rows.map((row) => COLUMNS.map((c) => cell(c === 'company' ? report.company : row[c])).join(',')),
    '',
  ].join('\r\n');
}
