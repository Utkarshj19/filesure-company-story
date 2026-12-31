import { useState } from 'react';
import { date } from '../processing/format';
import { timeline, type TimelineKind } from '../processing/profileViews';
import type { CompanyProfile } from '../processing/types';
import FilingRef from './FilingRef';

const FILTERS: [TimelineKind | 'all', string][] = [
  ['all', 'All events'],
  ['company', 'Company events'],
  ['accounts', 'Accounts'],
];

export default function Timeline({ profile }: { profile: CompanyProfile }) {
  const [filter, setFilter] = useState<TimelineKind | 'all'>('all');
  const events = timeline(profile).filter((e) => filter === 'all' || e.kind === filter);

  return (
    <section id="timeline" aria-labelledby="timeline-title">
      <h2 id="timeline-title">Company timeline</h2>
      <p className="intro">Ordered by filing date, which may differ from the date an event took place.</p>
      <div className="toggle" role="group" aria-label="Filter timeline">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>
      {events.length ? (
        <ol className="timeline">
          {events.map((e) => (
            <li key={e.id} className={e.kind}>
              <time dateTime={e.date}>{date(e.date)}</time>
              <div>
                <h3>
                  {e.title} <FilingRef id={e.id} />
                </h3>
                <p>{e.detail}</p>
                {e.notes.length > 0 && (
                  <ul className="milestones">
                    {e.notes.map((note) => (
                      <li key={note} className="tag gold">
                        {note}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">No events of this kind in the data.</p>
      )}
    </section>
  );
}
