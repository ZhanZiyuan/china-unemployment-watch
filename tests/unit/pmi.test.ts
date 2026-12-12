import { expect, it } from 'vitest';
import { releaseIndexFile, releaseIndexSchema } from '../../scripts/replay-history';
import { parsePmi, parseSectorPmi } from '../../scripts/sources/nbs-pmi';
import { readJson, readOriginal } from '../../scripts/storage';

it.each([
  ['2024年3月', 48.1, 46.6, 52.2, 53.0],
  ['2026年10月', 48.4, 46.0, 49.8, 49.4],
  ['2026年11月', 48.3, 45.8, 50.5, 49.4],
] as const)('reads both staffing columns and the separate production and order fields in %s', async (
  month, manufacturing, nonmanufacturing, production, orders,
) => {
  const ledger = releaseIndexSchema.parse(await readJson(releaseIndexFile));
  const [hash, release] = Object.entries(ledger).find(([, r]) => r.title.startsWith(month + '中国采购经理'))!;
  const original = await readOriginal(hash);
  const sectors = parseSectorPmi(original, release);
  expect(sectors.find((r) => r.series_id === 'manufacturing_pmi_production')?.value).toBe(production);
  expect(sectors.find((r) => r.series_id === 'manufacturing_pmi_orders')?.value).toBe(orders);
  const rows = parsePmi(original, release).filter((r) => r.evidence.startsWith(month));
  expect(rows.map((r) => [r.series_id, r.value])).toEqual([
    ['manufacturing_pmi_employment', manufacturing], ['nonmanufacturing_pmi_employment', nonmanufacturing],
  ]);
});

const release = {
  kind: 'nbs-pmi' as const, title: '2024年3月中国采购经理指数运行情况',
  suffix: '202403/t20240331_1.html', listedDate: '2024-03-31',
};
const single = '<tr><th>日期</th><th>从业人员</th><th>新订单</th><th>生产</th><th>供应商配送时间</th><th>PMI</th></tr>';
const grouped = `<tr><td rowspan="2">日期</td><th colspan="4">分项</th><th rowspan="2">PMI</th></tr>
  <tr><th>从业 人员</th><th>新订单</th><th>生产</th><th>供应商配送时间</th></tr>`;
const data = '<tr><td>2024年3月</td><td>48.1</td><td>53.0</td><td>52.2</td><td>50.6</td><td>50.8</td></tr>';
function article(header: string, row = data, extra = '') {
  return {
    body: Buffer.from(`<meta name="PubDate" content="2024/03/31 09:30"><title>${release.title}</title>
      <div class="trs_editor_view"><table>${header}${row}</table>${extra}
      <table><tr><th></th><th>商务活动</th><th>从业人员</th><th>业务活动预期</th></tr>
      <tr><td>2024年3月</td><td>53.0</td><td>46.6</td><td>58.4</td></tr></table></div>`),
    meta: { url: 'https://www.stats.gov.cn/sj/zxfb/' + release.suffix, status: 200 as const,
      fetched_at: '2024-04-01T00:00:00.000Z', content_type: 'text/html' },
  };
}

it('handles reordered flat and grouped headers with spanning cells on both sides', () => {
  for (const header of [single, grouped]) {
    const original = article(header);
    expect(parsePmi(original, release).map((r) => r.value)).toEqual([48.1, 46.6]);
    expect(parseSectorPmi(original, release).map((r) => r.value)).toEqual([52.2, 53]);
  }
});

it.each([
  [single.replace('从业人员', '库存'), data, ''],
  [single.replace('新订单', '从业人员'), data, ''],
  [single.replace('生产', '商务活动'), data, ''],
  [single.replace('PMI', '商务活动'), data, ''],
  [single.replace('<th>从业人员', '<th colspan="2">从业人员').replace('<th>新订单</th>', ''), data, ''],
  [single, data, `<table>${single}${data}</table>`],
  [grouped.replace('colspan="4"', 'colspan="3"'), data, ''],
  [single, data.replace('<td>48.1</td>', ''), ''],
  [single, data.replace('48.1', '—'), ''],
  [single, data.replace('48.1', '101'), ''],
  [single, data.replace('3月', '2月'), ''],
  [single, data + data, ''],
])('rejects ambiguous tables, fields and malformed periods or rows %#', (header, row, extra) => {
  expect(() => parsePmi(article(header, row, extra), release)).toThrow();
});

it('rejects an ambiguous research field instead of publishing a guessed order value', () => {
  const original = article(single.replace('PMI', '新订单'));
  expect(() => parseSectorPmi(original, release)).toThrow('新订单');
});
