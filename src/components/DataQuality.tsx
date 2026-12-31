import { amount, date } from '../processing/format';
import { describeFiling, evidenceRecords, filingCoverage, revisionDifferences } from '../processing/profileViews';
import type { CompanyProfile, FindingType } from '../processing/types';
import FilingRef, { FilingRefs } from './FilingRef';

const COPY: Record<FindingType, { title: string; next: string }> = {
  'unusual-movement': {
    title: 'Unusual financial movement',
    next: 'Compare with the signed financial statements and confirm the amounts and unit.',
  },
  'missing-year': {
    title: 'A financial year has no accounts',
    next: 'Check the registry to see whether accounts were filed and left out of this data, or not filed.',
  },
  'loan-chronology': {
    title: 'Loan repayment filed before a registration',
    next: 'Obtain the loan documents and charge references to see whether these are one facility or two.',
  },
  'duplicate-equivalent': { title: 'Duplicate record', next: 'No action needed for the figures.' },
  'revised-accounts': { title: 'Revised accounts', next: 'Ask why the figures were revised if the difference matters to you.' },
  'duplicate-conflict': { title: 'Conflicting records', next: 'Confirm which version is correct.' },
  'unresolved-accounts': { title: 'Accounts could not be chosen', next: 'Confirm which filing is current.' },
  'invalid-record': { title: 'Unreadable record', next: 'Check the source record.' },
};

export default function DataQuality({ profile }: { profile: CompanyProfile }) {
  const findings = [...profile.findings].sort((a, b) => Number(b.severity === 'verify') - Number(a.severity === 'verify'));
  const coverage = filingCoverage(profile);
  const differences = revisionDifferences(profile);

  return (
    <section id="quality" aria-labelledby="quality-title">
      <h2 id="quality-title">Data quality</h2>
      <p className="intro">What was found in the records, how it was treated, and what to check.</p>

      {!findings.length && <p className="empty">No issues were detected.</p>}
      {findings.map((finding) => (
        <article key={finding.message} className={`finding ${finding.severity}`}>
          <header>
            <h3>{COPY[finding.type].title}</h3>
            <span className={`tag ${finding.severity === 'verify' ? 'gold' : ''}`}>
              {finding.severity === 'verify' ? 'To verify' : 'Handled by rule'}
            </span>
          </header>
          <p>{finding.message}</p>

          {finding.type === 'revised-accounts' &&
            differences
              .filter((d) => finding.financialYears.includes(d.financialYear))
              .map((d) => (
                <p key={d.originalId}>
                  Revenue {amount(d.revenue.before)} to {amount(d.revenue.after)} lakh; profit {amount(d.profit.before)} to{' '}
                  {amount(d.profit.after)} lakh.
                </p>
              ))}

          <details>
            <summary>Evidence: records as filed</summary>
            <ul className="evidence">
              {evidenceRecords(profile, finding).map((r) => (
                <li key={r.sourceIndex}>
                  <FilingRef id={r.raw.id} />
                  <span>
                    {r.raw.form}
                    {r.raw.financial_year && `, FY${r.raw.financial_year}`}, filed {date(r.filedDate)} (written {r.raw.filed})
                  </span>
                  <span>{describeFiling(r.raw)}</span>
                </li>
              ))}
            </ul>
          </details>
          <p className="next">{COPY[finding.type].next}</p>
        </article>
      ))}

      <article className="finding">
        <header>
          <h3>Annual return coverage</h3>
        </header>
        <p>
          A blank below means the filing is not in the supplied data. It does not show that the company failed to file it.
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
                  <td>{row.accounts.length ? <FilingRefs ids={row.accounts} /> : <span className="warn">Not in data</span>}</td>
                  <td>
                    {row.annualReturns.length ? <FilingRefs ids={row.annualReturns} /> : <span className="warn">Not in data</span>}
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
