import { describe, expect, it } from 'vitest';
import dataset from '../data/filings.json';
import { processFilings } from '../src/processing/processFilings';
import { companyStory, currentDirectors, evidenceRecords, filingCoverage, timeline } from '../src/processing/profileViews';

const profile = processFilings(dataset);

describe('profile views', () => {
  it('orders the timeline by filing date and leaves out annual returns', () => {
    const events = timeline(profile);
    expect(events.map((e) => e.date)).toEqual(events.map((e) => e.date).sort());
    expect(events).toHaveLength(15);
    expect(events.find((e) => e.id === 'S1166')!.notes).toEqual(['Later revised by S1171']);
    expect(events.find((e) => e.id === 'S1266')!.notes).toContain('Highest revenue in the data');
  });

  it('derives directors from the director filings', () => {
    expect(currentDirectors(profile)).toEqual(['Meera Joshi', 'Farah Khan']);
  });

  it('reports annual return coverage', () => {
    const withReturns = filingCoverage(profile).filter((r) => r.annualReturns.length);
    expect(withReturns.map((r) => r.financialYear)).toEqual(['2016-17', '2017-18', '2022-23']);
  });

  it('includes neighbouring years as evidence', () => {
    const finding = profile.findings.find((f) => f.type === 'unusual-movement')!;
    expect(evidenceRecords(profile, finding).map((r) => r.raw.id)).toEqual(['S1204', 'S1239', 'S1266']);
  });

  it('tells a story that does not claim a start of operations or a growth rate', () => {
    const text = companyStory(profile).map((s) => s.text).join(' ');
    expect(text).toContain('no growth rate');
    expect(text).not.toMatch(/commenced|began operations|started operations/i);
  });
});
