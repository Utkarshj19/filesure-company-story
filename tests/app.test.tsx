import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../src/App';

const html = renderToString(<App />);

describe('interface smoke test', () => {
  it('renders every section and the download link', () => {
    for (const id of ['overview', 'financials', 'timeline', 'quality', 'history']) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('download="filings.json"');
  });

  it('lists every filing and marks doubtful comparisons', () => {
    expect(html.match(/id="filing-S\d+"/g)).toHaveLength(18);
    expect(html).toContain('Not comparable');
  });
});
