import { useRef, useState } from 'react';
import { MAX_BYTES, parseDataset, type ValidationReport } from '../processing/dataset';
import { processFilings } from '../processing/processFilings';
import { analysisCsv, analysisReport } from '../processing/report';
import type { CompanyProfile, IssueCategory } from '../processing/types';

export interface Upload {
  /** The file exactly as chosen, so it can be downloaded unchanged. */
  file: File;
  profile: CompanyProfile;
  report: ValidationReport;
}

const ISSUE_LABELS: Record<IssueCategory, string> = {
  'missing-field': 'Missing required fields',
  'invalid-value': 'Invalid values',
  'invalid-date': 'Invalid dates',
  'unsupported-type': 'Unsupported filing types',
  'malformed-record': 'Malformed records',
};

export function save(name: string, content: Blob) {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Report({ report }: { report: ValidationReport }) {
  return (
    <>
      <dl className="counts">
        <div>
          <dt>Total records</dt>
          <dd>{report.total}</dd>
        </div>
        <div>
          <dt>Valid</dt>
          <dd>{report.valid}</dd>
        </div>
        <div>
          <dt>Rejected</dt>
          <dd>{report.rejected.length}</dd>
        </div>
        <div>
          <dt>Duplicate filing IDs</dt>
          <dd>{report.duplicateIds.length}</dd>
        </div>
      </dl>
      <p className="muted">
        These check the file’s structure. Unusual business figures are reported separately under data quality.
      </p>
      <ul className="issue-counts">
        {(Object.keys(ISSUE_LABELS) as IssueCategory[]).map((key) => (
          <li key={key}>
            {ISSUE_LABELS[key]}: <strong>{report.issueCounts[key]}</strong>
          </li>
        ))}
      </ul>
      {report.rejected.length > 0 && (
        <details open={report.rejected.length <= 5}>
          <summary>Rejected records ({report.rejected.length})</summary>
          {report.rejected.map((r) => (
            <div key={r.sourceIndex}>
              <p className="warn">
                Position {r.sourceIndex + 1}: {r.reason}
              </p>
              <pre>{JSON.stringify(r.raw, null, 2)}</pre>
            </div>
          ))}
        </details>
      )}
      {report.duplicateIds.length > 0 && (
        <details>
          <summary>Duplicate filing IDs ({report.duplicateIds.length})</summary>
          <ul>
            {report.duplicateIds.map((d) => (
              <li key={d.id}>
                {d.id}, positions {d.positions.join(', ')}. {d.treatment}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

interface Props {
  profile: CompanyProfile;
  sourceName: string;
  upload: Upload | null;
  showingUpload: boolean;
  onShow: (upload: boolean) => void;
  onUpload: (upload: Upload) => void;
}

export default function DatasetPanel({ profile, sourceName, upload, showingUpload, onShow, onUpload }: Props) {
  const [pending, setPending] = useState<Upload | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);

  async function choose(file: File) {
    const request = ++latest.current;
    setPending(null);
    setError('');
    if (file.size > MAX_BYTES) return setError(`${file.name} is larger than ${MAX_BYTES / 1_000_000} MB.`);
    try {
      const parsed = parseDataset(await file.text());
      if (request !== latest.current) return;
      if (!parsed.ok) return setError(`${file.name}: ${parsed.error}`);
      setPending({ file, report: parsed.report, profile: processFilings(parsed.dataset) });
    } catch {
      setError(`${file.name} could not be read.`);
    }
  }

  const stem = sourceName.replace(/\.json$/i, '');

  return (
    <div className="datasets">
      <div className="dataset-bar">
        <div className="toggle" role="group" aria-label="Dataset">
          <button type="button" aria-pressed={!showingUpload} onClick={() => onShow(false)}>
            Sample company
          </button>
          {upload && (
            <button type="button" aria-pressed={showingUpload} onClick={() => onShow(true)}>
              {upload.file.name}
            </button>
          )}
        </div>
        <label className="upload">
          Upload filing JSON
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Reset so that choosing the same file again is noticed.
              e.target.value = '';
              if (file) void choose(file);
            }}
          />
        </label>
        <div className="exports">
          <span>Analysis report:</span>
          <button
            type="button"
            onClick={() =>
              save(
                `${stem}-analysis.json`,
                new Blob([JSON.stringify(analysisReport(profile, sourceName), null, 2)], { type: 'application/json' }),
              )
            }
          >
            JSON
          </button>
          <button
            type="button"
            onClick={() =>
              // The byte order mark makes Excel read the file as UTF-8.
              save(`${stem}-analysis.csv`, new Blob(['\uFEFF', analysisCsv(profile, sourceName)], { type: 'text/csv' }))
            }
          >
            CSV
          </button>
        </div>
      </div>
      <p className="muted small">Uploaded files are read in your browser and are not sent anywhere.</p>

      {error && (
        <p className="callout" role="alert">
          {error}
        </p>
      )}

      {pending && (
        <div className="finding" role="region" aria-label="Validation summary">
          <h3>
            Validation summary: {pending.file.name} ({pending.profile.company})
          </h3>
          <Report report={pending.report} />
          {!pending.report.valid && <p className="warn">No record is usable, so there is nothing to analyse.</p>}
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={!pending.report.valid}
              onClick={() => {
                onUpload(pending);
                setPending(null);
                // Wait for the new dashboard to render, then show it from the top.
                requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
              }}
            >
              Show analysis
            </button>
            <button type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {showingUpload && upload && !pending && (
        <details>
          <summary>
            Validation summary: {upload.report.valid} of {upload.report.total} records valid,{' '}
            {upload.report.rejected.length} rejected
          </summary>
          <Report report={upload.report} />
        </details>
      )}
    </div>
  );
}
