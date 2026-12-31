import { useState } from 'react';
import dataset from '../data/filings.json';
// "no-inline" keeps the download a byte-for-byte copy of the file rather than a data URI.
import originalUrl from '../data/filings.json?url&no-inline';
import DataQuality from './components/DataQuality';
import DatasetPanel, { save, type Upload } from './components/DatasetPanel';
import Financials from './components/Financials';
import History from './components/History';
import Overview from './components/Overview';
import Timeline from './components/Timeline';
import { processFilings } from './processing/processFilings';

const sample = processFilings(dataset);

const SECTIONS = [
  ['overview', 'Overview'],
  ['financials', 'Financials'],
  ['timeline', 'Timeline'],
  ['quality', 'Data quality'],
  ['history', 'Filings'],
] as const;

export default function App() {
  const [upload, setUpload] = useState<Upload | null>(null);
  const [showingUpload, setShowingUpload] = useState(false);
  // Remounts the sections on a dataset change, so filters and open rows don't carry over.
  const [version, setVersion] = useState(0);

  const current = showingUpload ? upload : null;
  const profile = current?.profile ?? sample;
  const sourceName = current?.file.name ?? 'filings.json';

  const change = (showUpload: boolean) => {
    // A filing link belongs to the dataset it was followed in.
    if (window.location.hash.startsWith('#filing-')) window.history.replaceState(null, '', window.location.pathname);
    setShowingUpload(showUpload);
    setVersion((v) => v + 1);
  };

  const download = current ? (
    <button type="button" className="download" onClick={() => save(current.file.name, current.file)}>
      Download original JSON
    </button>
  ) : (
    <a className="download" href={originalUrl} download="filings.json">
      Download original JSON
    </a>
  );

  return (
    <>
      <a className="skip" href="#overview">
        Skip to content
      </a>
      <div className="topbar">
        <span className="brand">A Company’s Story</span>
        <nav aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
        {download}
      </div>
      <main>
        <DatasetPanel
          profile={profile}
          sourceName={sourceName}
          upload={upload}
          showingUpload={showingUpload}
          onShow={change}
          onUpload={(next) => {
            setUpload(next);
            change(true);
          }}
        />
        <div key={version}>
          <Overview profile={profile} uploaded={current !== null} />
          <Financials profile={profile} />
          <Timeline profile={profile} />
          <DataQuality profile={profile} />
          <History profile={profile} />
        </div>
      </main>
      <footer>
        <p>Built only from the supplied filings. It is not a verification of the company or legal or financial advice.</p>
        {download}
      </footer>
    </>
  );
}
