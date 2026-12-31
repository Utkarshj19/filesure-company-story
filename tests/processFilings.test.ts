import { describe, expect, it } from 'vitest';
import dataset from '../data/filings.json';
import { processFilings } from '../src/processing/processFilings';

const profile = processFilings(dataset);
const year = (fy: string) => profile.financialSeries.find((e) => e.financialYear === fy)!;
const reported = (fy: string) => {
  const entry = year(fy);
  if (entry.status !== 'reported') throw new Error(`FY${fy} is ${entry.status}`);
  return entry;
};
const findings = (type: string) => profile.findings.filter((f) => f.type === type);

describe('supplied dataset', () => {
  it('has the expected shape', () => {
    expect(profile.counts).toEqual({ rawRecords: 19, distinctIds: 18, accountsRecords: 10, filingTypes: 8 });
    expect(profile.filings).toHaveLength(18);
    expect(profile.invalidRecords).toEqual([]);
  });

  it('produces the expected financial series', () => {
    expect(profile.financialSeries.map((e) => [e.financialYear, e.revenueLakh, e.profitLakh])).toEqual([
      ['2016-17', 18.4, -3.1],
      ['2017-18', 96.4, 4.1],
      ['2018-19', 214.7, 18.2],
      ['2019-20', 198.3, -22.6],
      ['2020-21', null, null],
      ['2021-22', 412.9, 29.8],
      ['2022-23', 638, 54],
      ['2023-24', 8.91, 0.77],
      ['2024-25', 1124.6, 102.3],
    ]);
  });

  it('preserves original records without changing the input', () => {
    const input = structuredClone(dataset);
    const result = processFilings(input);
    expect(input).toEqual(dataset);
    expect(result.records.map((r) => r.raw)).toEqual(dataset.filings);
  });

  it('is deterministic', () => {
    expect(processFilings(dataset)).toEqual(profile);
  });

  it('counts S1081 once and keeps both occurrences', () => {
    expect(profile.duplicates).toHaveLength(1);
    const [group] = profile.duplicates;
    expect(group).toMatchObject({ id: 'S1081', kind: 'equivalent', differingFields: [] });
    expect(group!.occurrences.map((o) => o.raw.filed)).toEqual(['29/10/2019', '2019-10-29']);
  });

  it('prefers revised S1171 and retains S1166', () => {
    expect(reported('2021-22')).toMatchObject({ sourceFilingId: 'S1171', revised: true });
    expect(profile.revisions).toEqual([{ financialYear: '2021-22', preferredId: 'S1171', supersededIds: ['S1166'] }]);
    expect(profile.filings.find((f) => f.raw.id === 'S1166')!.financials).toEqual({
      revenueLakh: 402.9,
      profitLakh: 31.5,
    });
  });

  it('treats negative profit as valid data', () => {
    expect(reported('2016-17')).toMatchObject({ profitLakh: -3.1, marginPercent: -16.85, needsVerification: false });
    expect(reported('2019-20')).toMatchObject({ profitLakh: -22.6, marginPercent: -11.4, needsVerification: false });
    // No percentage change from a loss-making base.
    expect(reported('2017-18').yoy).toMatchObject({ profit: { absoluteLakh: 7.2, percent: null } });
  });

  it('keeps FY2020-21 missing and does not compare across it', () => {
    expect(year('2020-21').status).toBe('missing');
    expect(findings('missing-year').map((f) => f.financialYears)).toEqual([['2020-21']]);
    expect(reported('2021-22').yoy).toEqual({ available: false, reason: 'prior-year-unavailable' });
  });

  it('flags only S1239 as an unusual movement', () => {
    expect(findings('unusual-movement').map((f) => f.filingIds)).toEqual([['S1239']]);
    expect(reported('2023-24')).toMatchObject({ revenueLakh: 8.91, needsVerification: true, marginPercent: 8.64 });
    expect(reported('2024-25')).toMatchObject({ needsVerification: false, yoy: { involvesFlaggedValue: true } });
  });

  it('flags the loan chronology without asserting a link', () => {
    const [finding, ...rest] = findings('loan-chronology');
    expect(rest).toEqual([]);
    expect(finding!.filingIds).toEqual(['S1190', 'S1102']);
    expect(finding!.message).toContain('does not establish');
  });
});

// Small made-up inputs for cases the supplied file does not contain.
const accounts = (id: string, fy: string, revenue: number, extra: object = {}) => ({
  id,
  form: 'Accounts',
  filed: '2030-01-01',
  financial_year: fy,
  unit: 'lakhs',
  revenue,
  profit: 1,
  ...extra,
});
const run = (...filings: unknown[]) => processFilings({ company: 'Test', filings });

describe('edge cases', () => {
  it('reports conflicting records sharing an ID and uses neither', () => {
    const result = run(accounts('X1', '2020-21', 10), accounts('X1', '2020-21', 11));
    expect(result.duplicates[0]).toMatchObject({ kind: 'conflicting', differingFields: ['revenueLakh'] });
    expect(result.filings).toEqual([]);
    expect(result.financialSeries).toMatchObject([{ status: 'unresolved', revenueLakh: null }]);
  });

  it('treats the same amount in different units as equivalent', () => {
    const result = run(accounts('X1', '2020-21', 100), accounts('X1', '2020-21', 1, { unit: 'crores', profit: 0.01 }));
    expect(result.duplicates[0]!.kind).toBe('equivalent');
  });

  it('does not prefer a later filing that is not marked revised', () => {
    const result = run(accounts('X1', '2020-21', 10), accounts('X2', '2020-21', 11, { filed: '2031-01-01' }));
    expect(result.financialSeries[0]!.status).toBe('unresolved');
  });

  it('flags a tenfold jump with only one neighbour as a pair', () => {
    const result = run(accounts('X1', '2020-21', 10), accounts('X2', '2021-22', 100));
    expect(result.findings.find((f) => f.type === 'unusual-movement')!.filingIds).toEqual(['X1', 'X2']);
  });

  it('keeps an unusable record and says why', () => {
    const result = run(accounts('X1', '2020-21', 10, { filed: '31/02/2030' }));
    expect(result.invalidRecords[0]!.reason).toContain('unrecognised date');
    expect(result.findings[0]!.type).toBe('invalid-record');
  });
});
