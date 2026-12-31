import { describe, expect, it } from 'vitest';
import { parseFilingDate, toLakh } from '../src/processing/normalize';

describe('currency conversion to ₹ lakh', () => {
  it('converts rupees, lakhs and crores', () => {
    expect(toLakh(1_840_000, 'rupees')).toBe(18.4);
    expect(toLakh(-310_000, 'rupees')).toBe(-3.1);
    expect(toLakh(96.4, 'lakhs')).toBe(96.4);
    expect(toLakh(6.38, 'crores')).toBe(638);
    expect(toLakh(0.54, 'crores')).toBe(54);
  });
});

describe('date parsing', () => {
  it('reads ISO and DD/MM/YYYY', () => {
    expect(parseFilingDate('2019-10-29')).toBe('2019-10-29');
    expect(parseFilingDate('29/10/2019')).toBe('2019-10-29');
    expect(parseFilingDate('03/04/2020')).toBe('2020-04-03');
    expect(parseFilingDate('29/02/2020')).toBe('2020-02-29');
  });

  it.each(['31/02/2020', '2019-02-29', '2019-13-01', '10/29/2019', '29-10-2019', '1/1/2020', ''])(
    'rejects "%s"',
    (input) => expect(parseFilingDate(input)).toBeNull(),
  );
});
