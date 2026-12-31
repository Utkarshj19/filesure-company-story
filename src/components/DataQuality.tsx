import { date } from '../processing/format';
import { explainFinding, findingCategory, type FindingCategory } from '../processing/evidence';
import { describeFiling, filingCoverage } from '../processing/profileViews';
import type { CompanyProfile, Finding } from '../processing/types';
import { useState } from 'react';
import FilingRef, { FilingRefs } from './FilingRef';

const TAGS: Record<FindingCategory, string> = {
  'validation-error': 'Validation error',
  anomaly: 'To verify',
  'handled-by-rule': 'Handled by rule',
};

const ORDER: FindingCategory[] = ['anomaly', 'handled-by-rule', 'validation-error'];

function FindingCard({ profile, finding }: { profile: CompanyProfile; finding: Finding }) {
  const [open, setOpen] = useState(false);
  const { category, title, rule, action, calculation, records, rejected } = explainFinding(profile, finding);

  return (
    <article className={`finding ${finding.severity}`}>
      <header>
        <h3>
          <button type="button" className="finding-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            {title}
            <span aria-hidden="true">{open ? ' −' : ' +'}</span>
          </button>
        </h3>
        <span className={`tag ${category === 'handled-by-rule' ? '' : 'gold'}`}>{TAGS[category]}</span>
      </header>
      <p>{finding.message}</p>
      <button type="button" className="investigate" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide evidence' : 'Investigate'}
      </button>

      {open && (
        <div className="investigation">
          <h4>Rule that triggered this</h4>
          <p>{rule}</p>
          <h4>{rejected ? 'Problems found' : 'Comparison'}</h4>
          <ul>
            {calculation.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <h4>Source records, as filed</h4>
          {rejected && (
            <>
              <p>Position {rejected.sourceIndex + 1} in the file</p>
              <pre>{JSON.stringify(rejected.raw, null, 2)}</pre>
            </>
          )}
          {!rejected && !records.length && <p>No record to show.</p>}
          {records.length > 0 && (
            <ul className="evidence">
              {records.map((r) => (
                <li key={r.sourceIndex}>
                  <FilingRef id={r.raw.id} />
                  <span>
                    {r.raw.form}
                    {r.raw.financial_year && `, FY${r.raw.financial_year}`}, filed {date(r.filedDate)} (written {r.raw.filed})
                  </span>
                  <span>{describeFiling(r.raw)}</span>
                  <details>
                    <summary>Original record, position {r.sourceIndex + 1}</summary>
                    <pre>{JSON.stringify(r.raw, null, 2)}</pre>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <h4>Suggested verification</h4>
          <p className="next">{action}</p>
        </div>
      )}
    </article>
  );
}

function Coverage({ ids, rejected }: { ids: string[]; rejected: boolean }) {
  if (ids.length) return <FilingRefs ids={ids} />;
  return <span className="warn">{rejected ? 'Rejected' : 'Not in data'}</span>;
}

export default function DataQuality({ profile }: { profile: CompanyProfile }) {
  const findings = [...profile.findings].sort(
    (a, b) => ORDER.indexOf(findingCategory(a)) - ORDER.indexOf(findingCategory(b)),
  );
  const coverage = filingCoverage(profile);

  return (
    <section id="quality" aria-labelledby="quality-title">
      <h2 id="quality-title">Data quality</h2>
      <p className="intro">What was found in the records, how it was treated, and what to check.</p>

      {!findings.length && <p className="empty">No issues were detected by the rules used here.</p>}
      {findings.map((finding) => (
        <FindingCard key={finding.message} profile={profile} finding={finding} />
      ))}

      <article className="finding">
        <header>
          <h3>Annual return coverage</h3>
        </header>
        <p>
          A blank below means the filing is not in the supplied data. It does not show that the company failed to file it. “Rejected” means a record was
          submitted but failed validation, so it is not used.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Accounts</th>
                <th scope="col">Annual return</th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((row) => (
                <tr key={row.financialYear}>
                  <th scope="row">FY{row.financialYear}</th>
                  <td>
                    <Coverage ids={row.accounts} rejected={row.accountsRejected} />
                  </td>
                  <td>
                    <Coverage ids={row.annualReturns} rejected={row.annualReturnRejected} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
