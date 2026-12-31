import { useEffect, useState } from 'react';
import { date } from '../processing/format';
import { describeFiling } from '../processing/profileViews';
import type { CompanyProfile, FilingRecord } from '../processing/types';
import FilingRef from './FilingRef';

const idFromHash = () => (typeof window === 'undefined' ? null : /^#filing-(.+)$/.exec(window.location.hash)?.[1] ?? null);

export default function History({ profile }: { profile: CompanyProfile }) {
  const [form, setForm] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<{ id: string } | null>(null);

  // Open a record when a filing reference is selected, or when the page loads on its link.
  useEffect(() => {
    const show = (id: string | null) => {
      if (!id) return;
      setForm('');
      setQuery('');
      setOpen((current) => new Set(current).add(id));
      setTarget({ id });
    };
    const onRef = (event: Event) => show((event as CustomEvent<string>).detail);
    const onHash = () => show(idFromHash());
    onHash();
    window.addEventListener('open-filing', onRef);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('open-filing', onRef);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    if (target) document.getElementById(`filing-${target.id}`)?.scrollIntoView({ block: 'start' });
  }, [target]);

  // Grouped from every valid record, so duplicates and superseded filings stay visible.
  const groups = new Map<string, FilingRecord[]>();
  for (const record of [...profile.records].sort((a, b) => a.filedDate.localeCompare(b.filedDate))) {
    groups.set(record.raw.id, [...(groups.get(record.raw.id) ?? []), record]);
  }
  const needle = query.trim().toLowerCase();
  const rows = [...groups].filter(
    ([, records]) =>
      (!form || records[0]!.raw.form === form) &&
      (!needle || JSON.stringify(records.map((r) => [r.raw, describeFiling(r.raw)])).toLowerCase().includes(needle)),
  );
  const forms = [...new Set(profile.records.map((r) => r.raw.form))];

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <section id="history" aria-labelledby="history-title">
      <h2 id="history-title">Filing history</h2>
      <div className="controls">
        <label>
          Type
          <select value={form} onChange={(e) => setForm(e.target.value)}>
            <option value="">All types</option>
            {forms.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Search
          <input type="search" value={query} placeholder="ID, name, year, lender" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <p aria-live="polite">
          {rows.length} of {groups.size} filings
        </p>
      </div>

      {!rows.length && (
        <div className="empty">
          <p>No filings match these filters.</p>
          <button
            type="button"
            onClick={() => {
              setForm('');
              setQuery('');
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      <ul className="history">
        {rows.map(([id, records]) => {
          const { raw, filedDate } = records[0]!;
          const expanded = open.has(id);
          const revisedBy = profile.revisions.find((r) => r.supersededIds.includes(id))?.preferredId;
          const replaces = profile.revisions.find((r) => r.preferredId === id)?.supersededIds;
          const flagged = profile.financialSeries.some(
            (e) => e.status === 'reported' && e.sourceFilingId === id && e.needsVerification,
          );
          return (
            <li key={id} id={`filing-${id}`}>
              <button type="button" className="row" aria-expanded={expanded} onClick={() => toggle(id)}>
                <strong>{id}</strong>
                <span>{raw.form}</span>
                <span>{date(filedDate)}</span>
                <span>{raw.financial_year ? `FY${raw.financial_year}` : ''}</span>
                <span className="summary">
                  {describeFiling(raw)}
                  {records.length > 1 && <span className="tag">{records.length} records</span>}
                  {revisedBy && <span className="tag">Superseded</span>}
                  {flagged && <span className="tag gold">Verify</span>}
                </span>
              </button>
              {expanded && (
                <div className="record">
                  {revisedBy && (
                    <p>
                      Superseded by the revised filing <FilingRef id={revisedBy} />. These are the original figures.
                    </p>
                  )}
                  {replaces?.map((original) => (
                    <p key={original}>
                      Revises <FilingRef id={original} />.
                    </p>
                  ))}
                  {records.map((r, i) => (
                    <div key={r.sourceIndex}>
                      <h3>
                        Original record{records.length > 1 ? ` ${i + 1} of ${records.length}` : ''}, position {r.sourceIndex + 1} in
                        the file
                      </h3>
                      <pre>{JSON.stringify(r.raw, null, 2)}</pre>
                      {r.financials && (
                        <p>
                          Normalised: revenue ₹{r.financials.revenueLakh} lakh, profit ₹{r.financials.profitLakh} lakh.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {profile.invalidRecords.length > 0 && (
        <p className="warn">Rejected records ({profile.invalidRecords.length}) are not listed here; see data quality.</p>
      )}
    </section>
  );
}
