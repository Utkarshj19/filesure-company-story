# Project handoff: A Company’s Story (FileSure take-home)

Written 31 December 2026. Reference build: `a-companys-story-v2.zip`
(SHA-256 `011483bfecb2f1e44ad26d590c1caeffa2967908c6a97e860c97375929ccd310`).

A new session will not have the earlier chat or its files. Give it this document **and** the ZIP (or your repository).

## 1. Assignment and product

This section records the requirements as the project owner described them in chat. **The official FileSure brief was never shared**, so check this against it, including deadline, submission format and any deployment or AI-conversation requirement.

- Take-home assignment for FileSure: an interactive company profile called “A Company’s Story”.
- Subject: Tarangini Packaging Private Limited. The company and every figure are synthetic.
- Audience: CAs, lawyers and business owners.
- No backend, database or AI API. Processing is deterministic.
- Processing logic is kept separate from React.
- Design: warm off-white, navy/charcoal type, muted green and gold, professional, responsive. No generic AI-dashboard styling, heavy gradients or needless animation.
- Sections: company overview, financial performance, timeline, data quality, filing history, download of the original JSON.
- Rules: do not invent company information, never silently correct suspicious figures, keep original records accessible, do not modify `data/filings.json`, preserve `ai-chats/`.
- Working style requested: act as development partner, make real changes, explain important decisions, move efficiently, prefer a polished coherent product over extra features.

## 2. Technology stack and architecture

| Item | Version used |
|---|---|
| React, React DOM | 19.3.1 |
| TypeScript | 5.9.3 (`~5.9`) |
| Vite | 8.4.6 |
| Vitest | 5.1.2 |
| Recharts | 3.11.3 |
| Styling | Plain CSS, one file |
| Fonts | Source Serif 4 and Source Sans 3, bundled through `@fontsource-variable` |
| Node | `^22.12.0`, or 24, or 26+ (from Vitest’s engine range) |

Data flows one way:

```text
data/filings.json
  -> processFilings()           validate, normalise, deduplicate, pick revisions,
  -> CompanyProfile             build series, detect findings
  -> profileViews.ts            story, timeline, coverage, evidence
  -> React components           display, filtering, open/close state
```

- `App.tsx` imports the JSON and calls `processFilings` once, at module load.
- The download is the same file imported with `?url&no-inline`, so there is no second copy to drift.
- There is no router. Navigation uses `#section` and `#filing-<ID>` anchors.
- A filing reference fires a browser `open-filing` event; `History` clears its filters, opens the row and scrolls to it.
- There is no state library.

## 3. Folder structure

```text
data/filings.json              original dataset, never modified
index.html  vite.config.ts  tsconfig.json  package.json  package-lock.json
README.md  .gitignore
src/
  main.tsx                     entry; loads fonts and CSS
  App.tsx                      header, navigation, sections, footer, download
  processing/
    types.ts                   raw filing union, CompanyProfile, findings
    normalize.ts               validation, dates, currency, financial-year labels
    duplicates.ts              repeated IDs
    revisions.ts               one set of accounts per year
    financials.ts              series, margin, year-over-year
    anomalies.ts               missing years, 10x movements, loan chronology
    processFilings.ts          single entry point
    profileViews.ts            read-only views for the UI
    format.ts                  amounts, percentages, dates
  components/
    Overview.tsx  Financials.tsx  Timeline.tsx
    DataQuality.tsx  History.tsx  FilingRef.tsx
  styles/global.css
tests/
  normalize.test.ts  processFilings.test.ts  profileViews.test.ts  app.test.tsx
```

`ai-chats/` is part of the owner’s repository plan but **is not in the ZIP** and was never seen in any session.

## 4. Dataset and processing rules

`data/filings.json`: SHA-256 `ba2e47f2f4185975d3f34483f1397baf8e0a6db06c57d84d1baddd862dadff1c`, 3,164 bytes. Top-level keys: `note`, `company`, `filings`.

- 19 record occurrences, 18 distinct filing IDs, 10 Accounts records (9 distinct IDs), 8 filing types.
- Common fields: `id`, `form`, `filed`, `financial_year` (may be null).

| Form | Extra fields | IDs |
|---|---|---|
| Incorporation | `directors`, `capital_inr` | S1001 |
| Accounts | `unit`, `revenue`, `profit`, optional `note` | S1014, S1042, S1081 (twice), S1129, S1166, S1171, S1204, S1239, S1266 |
| Annual return | `shareholders` | S1015, S1043, S1205 |
| Share allotment | `shares`, `raised_inr` | S1077 |
| Loan registered | `lender`, `amount_inr` | S1102 |
| Loan repaid | `lender`, `amount_inr` | S1190 |
| Director left | `name` | S1130 |
| Director joined | `name` | S1131 |

Important records:

- **S1081** appears twice, dated `29/10/2019` and `2019-10-29`, otherwise identical. Both are kept; counted once.
- **S1166 / S1171** are both FY2021-22. S1171 (filed 2022-12-15) is marked `Revised`: revenue 412.9, profit 29.8. S1166 (filed 2022-10-27): revenue 402.9, profit 31.5, retained.
- **FY2020-21** has no Accounts filing. Never filled or zeroed.
- **S1239** (FY2023-24): revenue 8.91 lakh, profit 0.77 lakh. Flagged, never rescaled.
- **S1190** (loan repaid, filed 2019-06-30) precedes **S1102** (loan registered, filed 2020-01-20). Both Sample Bank, ₹120 lakh, no loan reference. Not assumed to be one loan.
- **S1014** and **S1129** have negative profit, which is valid.
- **S1001**: incorporated 2016-07-11. This says nothing about when operations started.
- **S1130 / S1131**: Arvind Rao left and Farah Khan joined, both filed 2020-12-02.

Rules:

| Topic | Rule |
|---|---|
| Units | rupees ÷ 100000; lakhs unchanged; crores × 100; rounded to 6 decimals |
| Dates | `YYYY-MM-DD` or `DD/MM/YYYY`; impossible dates rejected |
| Invalid records | Excluded from analysis, kept with a reason, reported as a finding |
| Duplicates | Same ID, same normalised fields: counted once. Any difference: conflict, neither used |
| Revisions | Exactly one filing marked `Revised`, filed no earlier than the others; otherwise the year is `unresolved` |
| Originals | Input never mutated; raw records kept beside derived values |

## 5. What the processing engine does

`processFilings(dataset: unknown): CompanyProfile` is deterministic. It throws only if `company` or the `filings` array is missing.

It returns: `company`, `dataNote`, `counts`, `records` (every valid occurrence), `invalidRecords`, `filings` (deduplicated, by filing date), `duplicates`, `revisions`, `financialSeries` (continuous years, each `reported`, `missing` or `unresolved`) and `findings`.

Findings have `type`, `severity` (`info` or `verify`), `message`, `filingIds`, `financialYears`. On this dataset there are five:

| Finding | Severity |
|---|---|
| S1081 equivalent duplicate | info |
| FY2021-22 revised accounts | info |
| FY2020-21 missing | verify |
| S1239 unusual movement | verify |
| S1190 / S1102 loan chronology | verify |

Annual-return coverage is **not** an engine finding; it comes from `filingCoverage` in `profileViews.ts`.

## 6. What the frontend implements

**Header and footer.** Sticky header with links to the five sections, a download button (repeated in the footer), a skip link, and a note that this is not verification or legal or financial advice.

**Overview.** Company name, incorporation date, synthetic-data note; latest-year revenue, profit and margin; years with accounts (8 of 9); items to verify (3, links to data quality); a rule-generated story with filing references; current directors per the filings (Meera Joshi, Farah Khan); filing counts by type.

**Financial performance.** Warning above the charts for FY2023-24. Two bar charts (revenue, profit or loss) in ₹ lakh with a shaded “No data” band for FY2020-21, a gold “Verify” bar for FY2023-24 and hover/tap tooltips. Table with revenue, profit, margin, changes and source filing.

**Timeline.** 15 events (everything except the 3 annual returns), by filing date, with milestone tags. Filter buttons: All events, Company events, Accounts.

**Data quality.** One card per finding, “To verify” first, each with an expandable evidence list (records as filed) and a suggested next check. The revision card shows before and after figures. A final card shows accounts and annual-return coverage by year.

**Filing history.** All 18 filings. Type filter, text search, result count, empty state with “Clear filters”. Each row expands to the original JSON of every occurrence, with normalised amounts and links between S1166 and S1171.

**Interactions.** Any filing ID opens that record in the history. “Download original JSON” saves `filings.json`.

**Layout.** One breakpoint at 800px: stacked charts and rows, scrollable wide tables.

## 7. Calculations and anomaly decisions

| FY | Revenue ₹ lakh | Profit ₹ lakh | Margin | Source |
|---|---:|---:|---:|---|
| 2016-17 | 18.40 | -3.10 | -16.85% | S1014 |
| 2017-18 | 96.40 | 4.10 | 4.25% | S1042 |
| 2018-19 | 214.70 | 18.20 | 8.48% | S1081 |
| 2019-20 | 198.30 | -22.60 | -11.40% | S1129 |
| 2020-21 | Missing | Missing | | |
| 2021-22 | 412.90 | 29.80 | 7.22% | S1171 |
| 2022-23 | 638.00 | 54.00 | 8.46% | S1204 |
| 2023-24 | 8.91 | 0.77 | 8.64% | S1239 |
| 2024-25 | 1124.60 | 102.30 | 9.10% | S1266 |

- Margin = profit ÷ revenue; null if revenue is not positive.
- Year-over-year compares consecutive years only. FY2021-22 has none.
- Percentage change is null when the earlier value is zero or negative; the absolute change is still given.
- **Unusual movement:** revenue at least 10× above, or at most a tenth of, both neighbouring years. With a single neighbour the pair is flagged. Years already isolated as outliers are excluded from that second pass, so FY2024-25 is not flagged. A lower percentage threshold would have flagged normal early growth (18.40 to 96.40).
- The engine still calculates changes into and out of FY2023-24 and marks them `involvesFlaggedValue`; the UI shows “Not comparable”.
- S1239’s margin is close to its neighbours. That is consistent with a unit or scale error affecting both figures, but does not prove one. Values stay as filed.
- **Loan chronology:** a repayment with no matching registration (by reference, otherwise lender and amount) filed on or before it.

## 8. Tests and build status

Rerun for this handoff from a clean extraction of the v2 ZIP, on Node 22.24.0:

- `npm ci`: succeeded, 0 vulnerabilities reported.
- `npm test`: **4 files, 31 of 31 tests passed.**
- `npm run typecheck`: passed.
- `npm run build`: succeeded, with a chunk-size warning. JS 670.52 kB (196.42 kB gzip), CSS 15.57 kB (4.53 kB gzip).

| File | Tests | Covers |
|---|---:|---|
| `normalize.test.ts` | 9 | conversions; both date formats; 7 rejected inputs |
| `processFilings.test.ts` | 15 | counts, series, originals, determinism, S1081, S1171, losses, gap, S1239, loans, conflicts, units, revisions, pair flag, invalid record |
| `profileViews.test.ts` | 5 | timeline, directors, return coverage, evidence, story wording |
| `app.test.tsx` | 2 | server-render smoke test: sections, download, 18 rows, “Not comparable” |

One-off browser check during development (headless Chromium, 1280px and 375px), **not saved as a test**: no page-level horizontal overflow, no console errors or warnings, a filing reference opened its record, the search empty state appeared, and the downloaded file’s checksum matched the original.

**Verified by the owner:** the engine stage only (Node 22.15.0, 24/24 tests, type-check, build). No owner verification of the v2 frontend has been reported.

## 9. Completed and remaining

Completed:

- Project setup, processing engine, all six requested sections, download, responsive styling, tests, README.

Remaining:

- Apply v2 to the repository and verify it locally.
- Commit, push and (if required) deploy. Nothing has been pushed or deployed from these sessions.
- Real-device, cross-browser and accessibility testing.
- Editorial review of the generated story and data-quality wording.
- Anything in the official brief not captured in section 1.

## 10. Limitations and unverified items

No functional bug was found in the checks above. That is not proof there are none.

Behaviour to be aware of:

- The overview’s headline metrics show no warning if the latest year itself is flagged. This does not occur with the current data.
- The 10× threshold misses smaller errors, and only revenue triggers it; an odd profit figure alone is not detected.
- Only the exact word `Revised` (any case) marks a revision.
- Negative revenue passes validation.
- Conflicting filings are left out of the timeline; in the history, their row summary shows only the first version.
- Loans are only checked for repayments lacking an earlier registration.
- The story is built by fixed rules and does not mention the loans or the revision.
- `vite.config.ts` sets no `base`; hosting under a subpath such as GitHub Pages needs one.
- The JS bundle is above Vite’s 500 kB warning.

Not tested: real phones, Safari, Firefox, screen readers, keyboard-only use, colour contrast, printing, opening the page directly on a `#filing-…` link, and any hosting platform.

Data limits: only filing dates are given; there is no loan reference; a filing absent from this data does not show it was never filed; whether S1239 is wrong cannot be settled from the data.

## 11. Install and run locally

Unzip into an empty folder, or use your repository after section 12.

```bash
node -v            # ^22.12.0, 24, or 26+
npm ci             # exact versions from the lockfile
npm test           # expect 31 passed
npm run typecheck
npm run dev        # open the URL Vite prints, usually http://localhost:5173
```

Production check:

```bash
npm run build
npm run preview    # usually http://localhost:4173
```

## 12. GitHub branch and safe integration

**Branch state is unknown.** No session had access to GitHub. A branch name, `processing-engine`, was suggested for the engine stage; whether it was used has not been confirmed. The owner reported the engine as integrated locally.

Do **not** unzip straight over the repository. Commit first, work on a new branch and compare. In bash or Git Bash, from the repository root:

```bash
git status                       # commit or stash anything outstanding
git branch -a                    # see what exists
git switch -c frontend           # branch from wherever the engine now lives
mkdir ../v2 && unzip -q /path/to/a-companys-story-v2.zip -d ../v2
diff -rq ../v2 . -x .git -x node_modules -x dist -x ai-chats
```

New files and folders, safe to copy if `diff` shows you have nothing at those paths:

```bash
cp -rn ../v2/src/components src/
cp -n  ../v2/src/processing/format.ts ../v2/src/processing/profileViews.ts src/processing/
cp -n  ../v2/tests/app.test.tsx ../v2/tests/profileViews.test.ts tests/
```

`-n` skips existing files, so check `diff` again for anything not copied.

Files the frontend stage changed. Review each, and merge by hand if you edited it:

```bash
git diff --no-index src/App.tsx ../v2/src/App.tsx
# repeat for: src/main.tsx  src/styles/global.css  README.md  package.json  package-lock.json
```

If your copies are unmodified since the engine ZIP, copy the v2 versions across. Take `package.json` and `package-lock.json` together. Keep your own `data/filings.json` and leave `ai-chats/` alone.

```bash
npm ci && npm test && npm run build
git status && git diff --stat
git add -A && git commit -m "Add company profile interface"
git push -u origin frontend
```

Check `git status` before `git add -A` so nothing unintended is committed.

## 13. Next steps, in priority order

1. Read the official brief against section 1 and note gaps.
2. If AI conversations must be submitted, export this one into `ai-chats/` **before leaving this account**.
3. Integrate v2 (section 12) and run the checks.
4. Review every sentence in the app, especially the story and data-quality cards.
5. Test on a real phone, a second browser and with the keyboard only; fix what turns up.
6. Deploy if required, setting `base` if the host needs it, and test the download on the live site.
7. Make sure you can explain the decisions in sections 4 and 7 yourself.
8. Optional: save the browser checks as tests, split the chart bundle, warn in the overview when the latest year is flagged.

## Prompt to start the next session

> Read PROJECT_HANDOFF.md and the attached project ZIP. Verify the current state by running the tests and build before changing anything. Do not modify data/filings.json or ai-chats/. Then help me with the next steps in section 13.

## Appendix: token-saver snapshot

This is the short note saved after the frontend stage. The sections above take precedence.

> ### FileSure "A Company's Story": distilled
> 
> - Stack: React, TypeScript, Vite, plain CSS, Recharts, Vitest. No backend or AI API.
> - `data/filings.json` is the only data source and must stay unchanged.
> - `processFilings()` (src/processing) is the single source of figures; React only displays.
> - Rules: amounts in ₹ lakh; S1081 counted once; S1171 (Revised) preferred, S1166 kept; FY2020-21 missing, never zero; no YoY across gaps; unusual movement is 10x against both neighbours; S1239 flagged, never corrected; loan records not assumed linked; dates are filing dates.
> - Verified by user: Node 22.15.0, 24/24 tests, typecheck and build passing.
> - Keep `ai-chats/` untouched.
> - Interface built: 31/31 tests, typecheck and build passing. Delivered as a-companys-story-v2.zip.
> - UI helpers: src/processing/profileViews.ts and format.ts. Engine files unchanged.
> - Next: apply locally, review on a real phone, deploy if the assignment needs it.
