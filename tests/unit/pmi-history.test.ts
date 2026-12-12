import { expect, it } from 'vitest';
import { observationKey, observationSchema, type Observation } from '../../src/lib/market/schema';
import { observationsFile, observationsSchema, readJson } from '../../scripts/storage';
import { uniqueRows } from '../../scripts/quality';
import { employment } from '../fixtures/manufacturing-employment.json';

// Transcribed from the four NBS Table 1 employment columns, independently of the HTML parser.
function checkHistory(rows: Observation[]) {
  const byKey = uniqueRows(rows);
  const dates = new Set<string>();
  for (const [month, value] of Object.entries(employment)) {
    const key = `nbs-pmi/manufacturing_pmi_employment/${month}-01`;
    const row = byKey.get(key);
    if (row?.value !== value) throw new Error(`Employment mismatch: ${key} expected ${value}, found ${row?.value}`);
    if (dates.has(row.publication_date)) throw new Error(`Duplicate issue date: ${row.publication_date}`);
    dates.add(row.publication_date);
  }
}

it('matches every audited month to the independently recorded NBS employment column', async () => {
  expect(Object.keys(employment)).toHaveLength(47);
  const rows = observationsSchema.parse(await readJson(observationsFile));
  checkHistory(rows);
  // The archive listing is dated April 11. The release itself was published on March 31.
  expect(rows.find((r) => observationKey(r) === 'nbs-pmi/manufacturing_pmi_employment/2024-03-01')).toMatchObject({
    source_url: 'https://www.stats.gov.cn/zwfwck/sjfb/202404/t20240411_1948446.html',
    raw_sha256: 'd49ce9cfc27efbd1a079aeadbc03a1c0a9bae29663d4b7a72472791fc772d646',
    publication_date: '2024-03-31', published_at: '2024-03-31T01:30:00.000Z',
    fetched_at: '2026-11-17T13:32:10.210Z', revision_id: null,
  });
});

it('rejects an in-range order value, a missing month and a duplicate key', async () => {
  const rows = observationsSchema.parse(await readJson(observationsFile));
  const key = 'nbs-pmi/manufacturing_pmi_employment/2024-03-01';
  const row = rows.find((r) => observationKey(r) === key)!;
  const wrong = observationSchema.parse({ ...row, value: 53, evidence: '2024年3月 制造业从业人员 53.0' });
  expect(() => checkHistory(rows.map((r) => r === row ? wrong : r))).toThrow('2024-03-01 expected 48.1, found 53');
  expect(() => checkHistory(rows.filter((r) => r !== row))).toThrow('2024-03-01 expected 48.1, found undefined');
  expect(() => checkHistory([...rows, row])).toThrow('Duplicate observation');
});
