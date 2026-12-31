import { describe, expect, it } from 'vitest';
import example from '../examples/sample-upload.json?raw';
import sample from '../data/filings.json?raw';
import { parseDataset } from '../src/processing/dataset';
import { explainFinding } from '../src/processing/evidence';
import { processFilings } from '../src/processing/processFilings';
import { companyStory, filingCoverage, timeline } from '../src/processing/profileViews';
import { analysisCsv, analysisReport } from '../src/processing/report';

const parsed = (text: string) => {
  const result = parseDataset(text);
  if (!result.ok) throw new Error(result.error);
  return { ...result, profile: processFilings(result.dataset) };
};
const wrap = (filings: unknown[]) => JSON.stringify({ company: 'Test', filings });
const loan = (extra: object = {}) => ({
  id: 'L1',
  form: 'Loan repaid',
  filed: '2020-01-01',
  lender: 'Bank',
  amount_inr: 100,
  ...extra,
});

describe('upload validation', () => {
  it.each([
    ['', 'empty'],
    ['{oops', 'not valid JSON'],
    ['[]', 'top level'],
    ['null', 'top level'],
    ['{"filings": []}', '"company"'],
    ['{"company": "A", "filings": {}}', 'must be an array'],
    ['{"company": "A", "filings": []}', 'nothing to analyse'],
    [wrap(Array(2001).fill({})), 'more than'],
  ])('rejects input %#', (text, message) => {
    expect(parseDataset(text)).toMatchObject({ ok: false, error: expect.stringContaining(message) });
  });

  it('accounts for every record in the example file', () => {
    const { report, profile } = parsed(example);
    expect(report).toMatchObject({ total: 12, valid: 8 });
    expect(report.rejected.map((r) => r.sourceIndex + 1)).toEqual([9, 10, 11, 12]);
    expect(report.issueCounts).toEqual({
      'missing-field': 1,
      'invalid-value': 0,
      'invalid-date': 1,
      'unsupported-type': 1,
      'malformed-record': 1,
    });
    expect(report.duplicateIds).toMatchObject([{ id: 'E003', positions: [3, 4] }]);
    expect(profile.findings.map((f) => f.type)).toEqual(
      expect.arrayContaining(['invalid-record', 'missing-year', 'unusual-movement', 'loan-chronology']),
    );
  });

  it('lists every problem in a record, not only the first', () => {
    const { report } = parsed(wrap([{ form: 'Accounts', filed: 'soon', revenue: '5' }]));
    expect(report.rejected[0]!.reason).toBe(
      'missing "id"; unrecognised date "soon"; missing "financial_year"; missing "unit"; invalid "revenue"; missing "profit"',
    );
  });

  it('reports a duplicate ID when one copy is rejected', () => {
    const { report } = parsed(wrap([loan(), loan({ filed: 'bad' })]));
    expect(report.duplicateIds[0]!.treatment).toContain('rejected');
  });

  it('accepts an absent financial year on forms that do not need one', () => {
    expect(parsed(wrap([loan()])).report.valid).toBe(1);
  });

  it('rejects implausible years and amounts', () => {
    const { report } = parsed(wrap([loan({ financial_year: '9000-01' }), loan({ amount_inr: 1e300 })]));
    expect(report.valid).toBe(0);
  });

  it('does not crash on a non-text note', () => {
    const filing = { id: 'A', form: 'Accounts', filed: '2020-01-01', financial_year: '2019-20', unit: 'lakhs' };
    const rows = [1, 2].map((n) => ({ ...filing, id: `A${n}`, revenue: 1, profit: 1, note: 5 }));
    expect(parsed(wrap(rows)).profile.financialSeries[0]!.status).toBe('unresolved');
  });

  it('says when a year is blank because its record was rejected', () => {
    const { profile } = parsed(example);
    expect(profile.findings.find((f) => f.type === 'missing-year')!.message).toContain('rejected in validation');
  });
});

describe('regressions', () => {
  const { profile, report } = parsed(example);

  it('labels the true highest revenue, even when that year needs verification', () => {
    const labelled = timeline(profile).filter((e) => e.notes.includes('Highest revenue in the data'));
    expect(labelled.map((e) => e.id)).toEqual(['E005']);
    expect(labelled[0]!.notes).toContain('Figures need verification');
  });

  it('says in the story that the FY2020-21 record was rejected, not absent', () => {
    const story = companyStory(profile).map((s) => s.text).join(' ');
    expect(story).toContain('no usable accounts filing for FY2020-21 because the submitted record was rejected');
    expect(story).not.toContain('There are no accounts');
    expect(companyStory(parsed(sample).profile).map((s) => s.text).join(' ')).toContain('There are no accounts for FY2020-21');
  });

  it('separates rejected records from absent ones in coverage, for both filing types', () => {
    const row = (year: string) => filingCoverage(profile).find((r) => r.financialYear === year)!;
    expect(row('2020-21')).toMatchObject({ accounts: [], accountsRejected: true, annualReturnRejected: false });

    const bad = { filed: 'bad', financial_year: '2021-22' };
    const other = parsed(
      wrap([
        { id: 'R1', form: 'Annual return', filed: '2021-01-01', financial_year: '2020-21', shareholders: 2 },
        { ...bad, id: 'R2', form: 'Annual return', shareholders: 2 },
      ]),
    ).profile;
    // A year known only from a rejected record still appears; its accounts are simply not in the data.
    expect(filingCoverage(other)[1]).toMatchObject({
      financialYear: '2021-22',
      annualReturns: [],
      annualReturnRejected: true,
      accountsRejected: false,
    });
    expect(other.financialSeries).toEqual([]);
  });

  it('uses the same 1-based positions in findings as in the validation summary', () => {
    const inFindings = profile.findings
      .filter((f) => f.type === 'invalid-record')
      .map((f) => Number(/position (\d+)/.exec(f.message)![1]));
    expect(inFindings).toEqual([9, 10, 11, 12]);
    expect(inFindings).toEqual(report.rejected.map((r) => r.sourceIndex + 1));
  });
});

describe('finding evidence', () => {
  const { profile } = parsed(sample);
  const explain = (type: string) => explainFinding(profile, profile.findings.find((f) => f.type === type)!);

  it('shows the comparison behind an unusual movement', () => {
    const { calculation, records, category } = explain('unusual-movement');
    expect(category).toBe('anomaly');
    expect(calculation).toEqual([
      'FY2022-23 revenue ₹638.00 lakh ÷ FY2023-24 ₹8.91 lakh = 71.60x',
      'FY2024-25 revenue ₹1,124.60 lakh ÷ FY2023-24 ₹8.91 lakh = 126.22x',
    ]);
    expect(records.map((r) => r.raw.id)).toEqual(['S1204', 'S1239', 'S1266']);
  });

  it('explains every finding, including rejected records', () => {
    for (const { profile: p } of [parsed(sample), parsed(example)]) {
      for (const finding of p.findings) {
        const result = explainFinding(p, finding);
        expect(result.rule).toBeTruthy();
        expect(result.action).toBeTruthy();
        expect(result.category === 'validation-error').toBe(finding.type === 'invalid-record');
        if (finding.type === 'invalid-record') expect(result.rejected).not.toBeNull();
      }
    }
  });
});

describe('analysis export', () => {
  const { profile } = parsed(example);

  it('includes summaries, references, findings and rejected records', () => {
    const report = analysisReport(profile, 'x.json');
    expect(report.financialSummary).toHaveLength(6);
    expect(report.filings.find((f) => f.id === 'E003')!.sourcePositions).toEqual([3, 4]);
    expect(report.findings).toHaveLength(profile.findings.length);
    expect(report.rejectedRecords).toHaveLength(4);
  });

  it('writes CSV with quoting and no runnable formulas', () => {
    const csv = analysisCsv(parsed(wrap([loan({ id: '=1+1', form: 'Loan repaid' })])).profile, 'x.json');
    expect(csv).toContain("'=1+1");
    expect(csv).not.toMatch(/(^|,)=1\+1/m);
    expect(analysisCsv(profile, 'x.json')).toContain('"');
  });
});
