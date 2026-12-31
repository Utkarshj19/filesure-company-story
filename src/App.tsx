import dataset from '../data/filings.json';
import { processFilings } from './processing/processFilings';

// Placeholder only: the profile interface is the next stage.
const profile = processFilings(dataset);

export default function App() {
  return (
    <main>
      <h1>{profile.company}</h1>
      <p>{profile.dataNote}</p>
      <p>
        Processing engine ready: {profile.counts.rawRecords} records, {profile.counts.distinctIds} filing IDs,{' '}
        {profile.findings.length} findings.
      </p>
    </main>
  );
}
