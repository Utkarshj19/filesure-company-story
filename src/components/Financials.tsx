import { Bar, BarChart, CartesianGrid, Rectangle, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { BarShapeProps } from 'recharts';
import { amount, percent, rupeesLakh, signedPercent } from '../processing/format';
import type { CompanyProfile, FinancialYearEntry, YearOverYear } from '../processing/types';
import FilingRef from './FilingRef';

type Metric = 'revenueLakh' | 'profitLakh';

function ChartTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload: FinancialYearEntry }[] }) {
  const entry = payload?.[0]?.payload;
  if (!active || !entry) return null;
  return (
    <div className="tooltip">
      <strong>FY{entry.financialYear}</strong>
      {entry.status === 'reported' ? (
        <>
          <div>Revenue {rupeesLakh(entry.revenueLakh)}</div>
          <div>Profit {rupeesLakh(entry.profitLakh)}</div>
          <div>
            Filing {entry.sourceFilingId}
            {entry.revised && ', revised'}
          </div>
          {entry.needsVerification && <div className="warn">Needs verification</div>}
        </>
      ) : (
        <div>No figures</div>
      )}
    </div>
  );
}

function Chart({ series, metric, title, color }: { series: FinancialYearEntry[]; metric: Metric; title: string; color: string }) {
  const gaps = series.filter((e) => e.status !== 'reported');

  const shape = (props: BarShapeProps) => {
    const entry = props.payload as FinancialYearEntry;
    const flagged = entry.status === 'reported' && entry.needsVerification;
    const x = Number(props.x) + Number(props.width) / 2;
    const top = Math.min(Number(props.y), Number(props.y) + Number(props.height));
    return (
      <g>
        <Rectangle {...props} fill={flagged ? 'var(--gold)' : color} />
        {flagged && (
          <text x={x} y={top - 18} textAnchor="middle" className="bar-flag">
            <tspan x={x}>Verify</tspan>
            <tspan x={x} dy="12">
              {amount(entry[metric])}
            </tspan>
          </text>
        )}
      </g>
    );
  };

  return (
    <figure>
      <figcaption>{title}, ₹ lakh</figcaption>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={series} margin={{ top: 28, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--rule)" vertical={false} />
          <XAxis
            dataKey="financialYear"
            tickFormatter={(label: string) => label.slice(2)}
            interval={series.length > 12 ? 'preserveStartEnd' : 0}
            tickLine={false}
            tick={{ fontSize: 11 }}
          />
          <YAxis width={44} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
          {gaps.map((g) => (
            <ReferenceArea
              key={g.financialYear}
              x1={g.financialYear}
              x2={g.financialYear}
              fill="var(--gap)"
              label={{ value: 'No data', angle: -90, fontSize: 11 }}
            />
          ))}
          <ReferenceLine y={0} stroke="var(--ink)" />
          <Tooltip content={<ChartTooltip />} />
          <Bar dataKey={metric} shape={shape} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

function Growth({ yoy, metric }: { yoy: YearOverYear; metric: 'revenue' | 'profit' }) {
  if (!yoy.available) return <span className="muted">{yoy.reason === 'no-prior-year' ? 'First year' : 'No prior year'}</span>;
  // The engine still calculates these; showing them would present a doubtful base as real growth.
  if (yoy.involvesFlaggedValue) return <span className="warn">Not comparable</span>;
  const { percent: value, absoluteLakh } = yoy[metric];
  if (value === null) return <span>{`${absoluteLakh > 0 ? '+' : ''}${amount(absoluteLakh)} lakh`}</span>;
  return <span>{signedPercent(value)}</span>;
}

export default function Financials({ profile }: { profile: CompanyProfile }) {
  const series = profile.financialSeries;
  const flags = profile.findings.filter((f) => f.type === 'unusual-movement');

  return (
    <section id="financials" aria-labelledby="financials-title">
      <h2 id="financials-title">Financial performance</h2>
      {!series.length ? (
        <p className="empty">No accounts filings to chart.</p>
      ) : (
        <>
          {flags.map((f) => (
            <div className="callout" key={f.message}>
              <strong>Do not read the change around FY{f.financialYears.join(' and FY')} as business performance yet.</strong>
              <p>
                {f.message} <a href="#quality">See the evidence</a>
              </p>
            </div>
          ))}
          <div className="charts">
            <Chart series={series} metric="revenueLakh" title="Revenue" color="var(--ink)" />
            <Chart series={series} metric="profitLakh" title="Profit or loss" color="var(--green)" />
          </div>
          <div className="scroll">
            <table className="figures">
              <thead>
                <tr>
                  <th scope="col">Year</th>
                  <th scope="col">Revenue (₹ lakh)</th>
                  <th scope="col">Profit (₹ lakh)</th>
                  <th scope="col">Margin</th>
                  <th scope="col">Revenue change</th>
                  <th scope="col">Profit change</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {series.map((e) =>
                  e.status === 'reported' ? (
                    <tr key={e.financialYear} className={e.needsVerification ? 'flagged' : undefined}>
                      <th scope="row">
                        FY{e.financialYear}
                        {e.needsVerification && <span className="tag gold">Verify</span>}
                        {e.revised && <span className="tag">Revised</span>}
                      </th>
                      <td>{amount(e.revenueLakh)}</td>
                      <td>{amount(e.profitLakh)}</td>
                      <td>{percent(e.marginPercent)}</td>
                      <td>
                        <Growth yoy={e.yoy} metric="revenue" />
                      </td>
                      <td>
                        <Growth yoy={e.yoy} metric="profit" />
                      </td>
                      <td>
                        <FilingRef id={e.sourceFilingId} />
                      </td>
                    </tr>
                  ) : (
                    <tr key={e.financialYear} className="gap">
                      <th scope="row">FY{e.financialYear}</th>
                      <td colSpan={6}>
                        {e.status === 'missing' ? profile.invalidRecords.length
                          ? 'No usable accounts filing (see rejected records)'
                          : 'No accounts filing in the supplied data' : 'Conflicting filings; no figure chosen'}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          <p className="footnote">
            Change compares consecutive years only. Where profit was a loss in the earlier year, the change is shown in ₹
            lakh instead of a percentage.
          </p>
        </>
      )}
    </section>
  );
}
