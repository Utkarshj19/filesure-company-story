import dataset from '../data/filings.json';
// "no-inline" keeps the download a byte-for-byte copy of the file rather than a data URI.
import originalUrl from '../data/filings.json?url&no-inline';
import DataQuality from './components/DataQuality';
import Financials from './components/Financials';
import History from './components/History';
import Overview from './components/Overview';
import Timeline from './components/Timeline';
import { processFilings } from './processing/processFilings';

const profile = processFilings(dataset);

const SECTIONS = [
  ['overview', 'Overview'],
  ['financials', 'Financials'],
  ['timeline', 'Timeline'],
  ['quality', 'Data quality'],
  ['history', 'Filings'],
] as const;

const Download = () => (
  <a className="download" href={originalUrl} download="filings.json">
    Download original JSON
  </a>
);

export default function App() {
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
        <Download />
      </div>
      <main>
        <Overview profile={profile} />
        <Financials profile={profile} />
        <Timeline profile={profile} />
        <DataQuality profile={profile} />
        <History profile={profile} />
      </main>
      <footer>
        <p>Built only from the supplied filings. It is not a verification of the company or legal or financial advice.</p>
        <Download />
      </footer>
    </>
  );
}
