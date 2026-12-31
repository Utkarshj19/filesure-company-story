import { date, percent, rupeesLakh } from '../processing/format';
import { companyStory, currentDirectors, formCounts, reportedYears } from '../processing/profileViews';
import type { CompanyProfile } from '../processing/types';
import FilingRef, { FilingRefs } from './FilingRef';

export default function Overview({ profile }: { profile: CompanyProfile }) {
  const years = reportedYears(profile);
  const latest = years.at(-1);
  const incorporation = profile.filings.find((f) => f.raw.form === 'Incorporation');
  const toVerify = profile.findings.filter((f) => f.severity === 'verify').length;

  return (
    <section id="overview" aria-labelledby="overview-title">
      <header className="masthead">
        <h1 id="overview-title">{profile.company}</h1>
        <p className="lede">
          {incorporation ? (
            <>
              Incorporated {date(incorporation.filedDate)} <FilingRef id={incorporation.raw.id} />
            </>
          ) : (
            'No incorporation filing in the data'
          )}
        </p>
        {profile.dataNote && <p className="notice">Synthetic dataset. {profile.dataNote}</p>}
      </header>

      {latest ? (
        <dl className="metrics">
          <div>
            <dt>Revenue, FY{latest.financialYear}</dt>
            <dd>{rupeesLakh(latest.revenueLakh)}</dd>
          </div>
          <div>
            <dt>Profit, FY{latest.financialYear}</dt>
            <dd>{rupeesLakh(latest.profitLakh)}</dd>
          </div>
          <div>
            <dt>Profit margin, FY{latest.financialYear}</dt>
            <dd>{percent(latest.marginPercent)}</dd>
          </div>
          <div>
            <dt>Years with accounts</dt>
            <dd>
              {years.length} of {profile.financialSeries.length}
            </dd>
          </div>
          <div className="verify">
            <dt>Items to verify</dt>
            <dd>
              <a href="#quality">{toVerify}</a>
            </dd>
          </div>
        </dl>
      ) : (
        <p className="empty">No accounts figures are available for this company.</p>
      )}

      <div className="split">
        <div>
          <h2>The story in the filings</h2>
          <ol className="story">
            {companyStory(profile).map((s) => (
              <li key={s.text}>
                {s.text} <FilingRefs ids={s.refs} />
              </li>
            ))}
          </ol>
        </div>
        <aside>
          <h3>Directors, per the filings supplied</h3>
          <p>{currentDirectors(profile).join(', ') || 'None recorded'}</p>
          <h3>Filings by type</h3>
          <table className="compact">
            <tbody>
              {formCounts(profile).map(({ form, filings, records }) => (
                <tr key={form}>
                  <th scope="row">{form}</th>
                  <td>
                    {filings}
                    {records !== filings && <small> ({records} records)</small>}
                  </td>
                </tr>
              ))}
              <tr className="total">
                <th scope="row">Total</th>
                <td>
                  {profile.counts.distinctIds}
                  <small> ({profile.counts.rawRecords} records)</small>
                </td>
              </tr>
            </tbody>
          </table>
        </aside>
      </div>
    </section>
  );
}
