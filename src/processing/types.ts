export type AmountUnit = 'rupees' | 'lakhs' | 'crores';

interface BaseFiling {
  id: string;
  /** As written in the source: ISO or DD/MM/YYYY. */
  filed: string;
  financial_year: string | null;
  note?: string;
}

export interface IncorporationFiling extends BaseFiling {
  form: 'Incorporation';
  directors: string[];
  capital_inr: number;
}

export interface AccountsFiling extends BaseFiling {
  form: 'Accounts';
  financial_year: string;
  unit: AmountUnit;
  revenue: number;
  profit: number;
}

export interface AnnualReturnFiling extends BaseFiling {
  form: 'Annual return';
  financial_year: string;
  shareholders: number;
}

export interface ShareAllotmentFiling extends BaseFiling {
  form: 'Share allotment';
  shares: number;
  raised_inr: number;
}

export interface LoanFiling extends BaseFiling {
  form: 'Loan registered' | 'Loan repaid';
  lender: string;
  amount_inr: number;
  /** Not present in the supplied data; used to link loans if it ever is. */
  loan_reference?: string;
}

export interface DirectorFiling extends BaseFiling {
  form: 'Director joined' | 'Director left';
  name: string;
}

export type RawFiling =
  | IncorporationFiling
  | AccountsFiling
  | AnnualReturnFiling
  | ShareAllotmentFiling
  | LoanFiling
  | DirectorFiling;

export type FilingForm = RawFiling['form'];

/** One occurrence in the source file, with derived values held beside the untouched original. */
export interface FilingRecord {
  /** Position in the source `filings` array. */
  sourceIndex: number;
  raw: RawFiling;
  filedDate: string;
  /** Present for Accounts only, in ₹ lakh. */
  financials: { revenueLakh: number; profitLakh: number } | null;
}

export type IssueCategory =
  | 'missing-field'
  | 'invalid-value'
  | 'invalid-date'
  | 'unsupported-type'
  | 'malformed-record';

export interface ValidationIssue {
  category: IssueCategory;
  detail: string;
}

export interface InvalidRecord {
  sourceIndex: number;
  raw: unknown;
  /** Every issue, joined for display. */
  reason: string;
  issues: ValidationIssue[];
}

/** One logical filing: all occurrences sharing an ID that agree with each other. */
export interface LogicalFiling extends FilingRecord {
  sourceIndexes: number[];
}

export interface DuplicateGroup {
  id: string;
  kind: 'equivalent' | 'conflicting';
  occurrences: FilingRecord[];
  differingFields: string[];
}

export interface Revision {
  financialYear: string;
  preferredId: string;
  supersededIds: string[];
}

export interface UnresolvedYear {
  financialYear: string;
  filingIds: string[];
  reason: string;
}

export type YoyUnavailableReason = 'no-prior-year' | 'prior-year-unavailable';

export interface Change {
  absoluteLakh: number;
  /** null when the prior value is zero or negative, so a percentage would mislead. */
  percent: number | null;
}

export type YearOverYear =
  | {
      available: true;
      comparedWith: string;
      revenue: Change;
      profit: Change;
      /** True if either year is flagged for verification. */
      involvesFlaggedValue: boolean;
    }
  | { available: false; reason: YoyUnavailableReason };

export type FinancialYearEntry =
  | {
      financialYear: string;
      status: 'reported';
      sourceFilingId: string;
      revenueLakh: number;
      profitLakh: number;
      marginPercent: number | null;
      revised: boolean;
      needsVerification: boolean;
      yoy: YearOverYear;
    }
  | {
      financialYear: string;
      status: 'missing' | 'unresolved';
      revenueLakh: null;
      profitLakh: null;
    };

export type FindingType =
  | 'invalid-record'
  | 'duplicate-equivalent'
  | 'duplicate-conflict'
  | 'revised-accounts'
  | 'unresolved-accounts'
  | 'missing-year'
  | 'unusual-movement'
  | 'loan-chronology';

export interface Finding {
  type: FindingType;
  severity: 'info' | 'verify';
  message: string;
  filingIds: string[];
  financialYears: string[];
  /** Set for invalid records, which may have no usable ID. */
  sourceIndex?: number;
}

export interface CompanyProfile {
  company: string;
  dataNote: string | null;
  counts: {
    rawRecords: number;
    distinctIds: number;
    accountsRecords: number;
    filingTypes: number;
  };
  /** Every valid source occurrence, duplicates included. */
  records: FilingRecord[];
  invalidRecords: InvalidRecord[];
  /** Deduplicated, oldest filing date first. Superseded accounts are kept. */
  filings: LogicalFiling[];
  duplicates: DuplicateGroup[];
  revisions: Revision[];
  financialSeries: FinancialYearEntry[];
  findings: Finding[];
}
