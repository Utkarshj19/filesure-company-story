# A Company’s Story

Take-home assignment for FileSure: a company profile for **Tarangini Packaging Private Limited**, built from a synthetic dataset (the company and every figure are made up).

A single-page company profile with an overview, financial performance, timeline, data quality notes, filing history and a download of the original JSON.

## Setup

Needs Node.js 22.12 or newer.

```bash
npm install
npm test          # run the Vitest suite once
npm run dev       # start the app
npm run build     # type-check and build
```

## Architecture

```text
data/filings.json          source data, never modified
src/processing/
  types.ts                 filing and profile types
  normalize.ts             validation, date parsing, conversion to ₹ lakh
  duplicates.ts            repeated filing IDs
  revisions.ts             one set of accounts per financial year
  financials.ts            series, margins, year-over-year
  anomalies.ts             missing years, unusual movements, loan chronology
  processFilings.ts        single entry point returning a CompanyProfile
  profileViews.ts          story, timeline, coverage and evidence for the UI
  format.ts                amounts, percentages, dates
src/components/            one component per section, display only
src/styles/global.css
tests/
```

The processing code is plain TypeScript with no React imports. The UI should call `processFilings` and only display its result. The JSON is imported from `data/`, so there is no second copy to drift.

## Interface decisions

- Each figure carries its filing ID, which opens the original record.
- Charts are bars with no trend line, so no line runs through the gap or the doubtful year.
- Percentage changes that involve a flagged year are shown as "Not comparable".
- The download is a byte-for-byte copy of `data/filings.json`.
- Fonts are bundled, so the app makes no third-party requests.

## Processing rules

| Topic | Rule |
|---|---|
| Amounts | rupees ÷ 100000, lakhs unchanged, crores × 100. Originals stay on each record. |
| Dates | `YYYY-MM-DD` or `DD/MM/YYYY`; impossible dates are rejected. |
| Invalid records | Excluded from analysis, kept with a reason. |
| Duplicates | Same ID and same normalized fields: counted once. Any difference: conflict, neither used. |
| Revisions | Exactly one filing marked `Revised`, filed no earlier than the others. Otherwise the year is `unresolved`. |
| Gaps | Kept as `null`, never zero. No year-over-year figure across a gap. |
| Percentage change | `null` when the prior value is zero or negative; absolute change is still given. |
| Margin | profit ÷ revenue; `null` when revenue is not positive. |
| Unusual movement | Revenue at least 10× above or below both neighbouring years. With one neighbour, the pair is flagged. |
| Loan chronology | A repayment with no matching registration filed on or before it (by reference, else lender and amount). |

`needsVerification` marks a flagged year, and `yoy.involvesFlaggedValue` marks any comparison that uses one.

## Limits of the data

- Only filing dates are given, not the dates loans were taken or repaid.
- There is no loan reference, so the two Sample Bank records cannot be linked with certainty.
- The incorporation date (2016-07-11) says nothing about when operations started.
- FY2020-21 has no Accounts filing here. That does not show none was ever filed.
- FY2023-24 (S1239) looks unusual, but the data cannot show whether it is wrong.
- The 10× threshold is a judgement call and will not catch smaller errors.
