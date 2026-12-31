/** Read-only views of a CompanyProfile for the interface. Figures come from the engine. */
import { date, rupeesLakh } from './format';
import { change } from './financials';
import { FIRST_YEAR, financialYearLabel, financialYearStart, isObject, LAST_YEAR, toLakh } from './normalize';
import type { CompanyProfile, FilingRecord, FinancialYearEntry, Finding, RawFiling } from './types';

export type ReportedYear = Extract<FinancialYearEntry, { status: 'reported' }>;

export const reportedYears = (profile: CompanyProfile) =>
  profile.financialSeries.filter((e): e is ReportedYear => e.status === 'reported');

/** A record's content in plain words, with amounts as filed. */
export function describeFiling(raw: RawFiling): string {
  const inr = (value: number) => rupeesLakh(toLakh(value, 'rupees'));
  switch (raw.form) {
    case 'Incorporation':
      return `Capital ${inr(raw.capital_inr)}. Directors: ${raw.directors.join(', ')}`;
    case 'Accounts':
      return `Revenue ${raw.revenue.toLocaleString('en-IN')} ${raw.unit}, profit ${raw.profit.toLocaleString('en-IN')} ${raw.unit}${raw.note ? ` (${raw.note})` : ''}`;
    case 'Annual return':
      return `${raw.shareholders} shareholders`;
    case 'Share allotment':
      return `${raw.shares.toLocaleString('en-IN')} shares, ${inr(raw.raised_inr)} raised`;
    case 'Loan registered':
    case 'Loan repaid':
      return `${raw.lender}, ${inr(raw.amount_inr)}`;
    case 'Director joined':
    case 'Director left':
      return raw.name;
  }
}

export interface Statement {
  text: string;
  refs: string[];
}

export function companyStory(profile: CompanyProfile): Statement[] {
  const years = reportedYears(profile);
  const statements: (Statement & { order: string })[] = [];
  const say = (order: string, text: string, refs: string[]) => statements.push({ order, text, refs });
  const filedOn = (id: string) => profile.filings.find((f) => f.raw.id === id)!.filedDate;
  const result = (y: ReportedYear) =>
    `revenue of ${rupeesLakh(y.revenueLakh)} and a ${y.profitLakh < 0 ? 'loss' : 'profit'} of ` +
    rupeesLakh(Math.abs(y.profitLakh));

  for (const { raw, filedDate } of profile.filings) {
    if (raw.form === 'Incorporation') {
      say(filedDate, `The company was incorporated on ${date(filedDate)}${raw.directors.length ? `, with ${raw.directors.join(' and ')} as directors` : ''}.`, [raw.id]);
    } else if (raw.form === 'Share allotment') {
      say(filedDate, `A share allotment filed on ${date(filedDate)} reports ${rupeesLakh(toLakh(raw.raised_inr, 'rupees'))} raised.`, [raw.id]);
    }
  }

  const first = years[0];
  if (first) say(filedOn(first.sourceFilingId), `The first accounts in the data, FY${first.financialYear}, report ${result(first)}.`, [first.sourceFilingId]);

  for (const y of years.filter((e) => e !== first && e.profitLakh < 0)) {
    say(filedOn(y.sourceFilingId), `FY${y.financialYear} reports ${result(y)}.`, [y.sourceFilingId]);
  }

  const changes = profile.filings.filter((f) => f.raw.form === 'Director left' || f.raw.form === 'Director joined');
  if (changes.length) {
    const parts = changes.map((f) => describeChange(f.raw));
    say(changes[0]!.filedDate, `Director filings from ${date(changes[0]!.filedDate)} record that ${parts.join(' and ')}.`, changes.map((f) => f.raw.id));
  }

  for (const gap of profile.financialSeries.filter((e) => e.status !== 'reported')) {
    // Placed after the accounts for the year before the gap.
    const before = years.filter((y) => y.financialYear < gap.financialYear).at(-1);
    const rejected = profile.invalidRecords.some(
      ({ raw }) => isObject(raw) && raw.form === 'Accounts' && raw.financial_year === gap.financialYear,
    );
    let why = `The accounts could not be resolved for FY${gap.financialYear}`;
    if (gap.status === 'missing') {
      why = rejected
        ? `There is no usable accounts filing for FY${gap.financialYear} because the submitted record was rejected in validation`
        : `There are no accounts for FY${gap.financialYear}`;
    }
    say(before ? filedOn(before.sourceFilingId) : '', `${why}, so that year is left blank.`, []);
  }

  const latest = years.at(-1);
  if (latest && latest !== first) {
    const caveat =
      latest.yoy.available && latest.yoy.involvesFlaggedValue
        ? ` The FY${latest.yoy.comparedWith} figures need verification, so no growth rate is drawn from them.`
        : latest.needsVerification
          ? ' These figures need verification.'
          : '';
    say(filedOn(latest.sourceFilingId), `The latest accounts, FY${latest.financialYear}, report ${result(latest)}.${caveat}`, [latest.sourceFilingId]);
  }

  return statements.sort((a, b) => a.order.localeCompare(b.order)).map(({ text, refs }) => ({ text, refs }));
}

const describeChange = (raw: RawFiling) =>
  raw.form === 'Director left' ? `${raw.name} left` : raw.form === 'Director joined' ? `${raw.name} joined` : '';

export function currentDirectors(profile: CompanyProfile): string[] {
  const directors = new Set<string>();
  for (const { raw } of profile.filings) {
    if (raw.form === 'Incorporation') raw.directors.forEach((d) => directors.add(d));
    if (raw.form === 'Director joined') directors.add(raw.name);
    if (raw.form === 'Director left') directors.delete(raw.name);
  }
  return [...directors];
}

export function formCounts(profile: CompanyProfile) {
  const forms = [...new Set(profile.records.map((r) => r.raw.form))];
  return forms.map((form) => ({
    form,
    filings: new Set(profile.records.filter((r) => r.raw.form === form).map((r) => r.raw.id)).size,
    records: profile.records.filter((r) => r.raw.form === form).length,
  }));
}

export type TimelineKind = 'company' | 'accounts';

export interface TimelineEvent {
  id: string;
  date: string;
  kind: TimelineKind;
  title: string;
  detail: string;
  notes: string[];
}

/** Everything except annual returns, ordered by filing date. */
export function timeline(profile: CompanyProfile): TimelineEvent[] {
  const years = reportedYears(profile);
  const milestones = new Map<string, string[]>();
  const mark = (year: ReportedYear | undefined, note: string) => {
    if (year) milestones.set(year.sourceFilingId, [...(milestones.get(year.sourceFilingId) ?? []), note]);
  };
  mark(years.find((y) => y.profitLakh > 0), 'First reported profit');
  mark(years.find((y) => y.profitLakh < 0), 'First reported loss');
  mark(
    [...years].sort((a, b) => b.revenueLakh - a.revenueLakh)[0],
    'Highest revenue in the data',
  );
  for (const y of years.filter((e) => e.needsVerification)) mark(y, 'Figures need verification');
  for (const r of profile.revisions) {
    for (const id of r.supersededIds) milestones.set(id, [`Later revised by ${r.preferredId}`]);
  }

  return profile.filings
    .filter((f) => f.raw.form !== 'Annual return')
    .map(({ raw, filedDate, financials }) => ({
      id: raw.id,
      date: filedDate,
      kind: raw.form === 'Accounts' ? 'accounts' : 'company',
      title: raw.form === 'Accounts' ? `FY${raw.financial_year} accounts` : raw.form,
      detail: financials
        ? `Revenue ${rupeesLakh(financials.revenueLakh)}, ${financials.profitLakh < 0 ? 'loss' : 'profit'} ${rupeesLakh(Math.abs(financials.profitLakh))}`
        : describeFiling(raw),
      notes: milestones.get(raw.id) ?? [],
    }));
}

/**
 * Which years, between the first and last year mentioned, have accounts and annual returns.
 * Rejected records are noted here but never used in any figure.
 */
export function filingCoverage(profile: CompanyProfile) {
  // A rejected record can only be placed in a year if its form and year are themselves readable.
  const rejected = profile.invalidRecords.flatMap(({ raw }) => {
    if (!isObject(raw) || (raw.form !== 'Accounts' && raw.form !== 'Annual return')) return [];
    const start = typeof raw.financial_year === 'string' ? financialYearStart(raw.financial_year) : null;
    return start !== null && start >= FIRST_YEAR && start <= LAST_YEAR ? [{ form: raw.form, start }] : [];
  });
  const starts = [
    ...profile.records.flatMap((r) => (r.raw.financial_year ? [financialYearStart(r.raw.financial_year)!] : [])),
    ...rejected.map((r) => r.start),
  ];
  if (!starts.length) return [];
  const first = Math.min(...starts);
  return Array.from({ length: Math.max(...starts) - first + 1 }, (_, i) => {
    const financialYear = financialYearLabel(first + i);
    const ids = (form: RawFiling['form']) =>
      profile.filings.filter((f) => f.raw.form === form && f.raw.financial_year === financialYear).map((f) => f.raw.id);
    const wasRejected = (form: RawFiling['form']) => rejected.some((r) => r.form === form && r.start === first + i);
    return {
      financialYear,
      accounts: ids('Accounts'),
      annualReturns: ids('Annual return'),
      accountsRejected: wasRejected('Accounts'),
      annualReturnRejected: wasRejected('Annual return'),
    };
  });
}

/** The filings a reader needs to check a finding, including neighbouring years for context. */
export function evidenceRecords(profile: CompanyProfile, finding: Finding): FilingRecord[] {
  const ids = new Set(finding.filingIds);
  if (finding.type === 'unusual-movement' || finding.type === 'missing-year') {
    for (const label of finding.financialYears) {
      const start = financialYearStart(label)!;
      for (const year of reportedYears(profile)) {
        if (Math.abs(financialYearStart(year.financialYear)! - start) === 1) ids.add(year.sourceFilingId);
      }
    }
  }
  return profile.records
    .filter((r) => ids.has(r.raw.id))
    .sort((a, b) => a.filedDate.localeCompare(b.filedDate) || a.sourceIndex - b.sourceIndex);
}

export function revisionDifferences(profile: CompanyProfile) {
  const financials = (id: string) => profile.filings.find((f) => f.raw.id === id)!.financials!;
  return profile.revisions.flatMap(({ financialYear, preferredId, supersededIds }) =>
    supersededIds.map((originalId) => {
      const [before, after] = [financials(originalId), financials(preferredId)];
      return {
        financialYear,
        originalId,
        preferredId,
        revenue: { before: before.revenueLakh, after: after.revenueLakh, ...change(before.revenueLakh, after.revenueLakh) },
        profit: { before: before.profitLakh, after: after.profitLakh, ...change(before.profitLakh, after.profitLakh) },
      };
    }),
  );
}
