import type { Original } from './http';
import { monthPeriod } from '../../src/lib/market/dates';
import type { ResearchSeries } from '../../src/lib/market/research-catalog';
import { exactMatch, researchRow } from '../research/observations';
import { makeRow, pmiTitle, readRelease, type Release, type ReleaseContent } from './nbs-release';

const monthLabel = /^(20\d{2})年(1[0-2]|[1-9])月$/;
const signatures = {
  manufacturing_pmi_employment: ['生产', '供应商配送时间'],
  nonmanufacturing_pmi_employment: ['商务活动', '业务活动预期'],
} as const;

function tableCells({ $, root, normalize }: ReleaseContent) {
  return root.find('table').toArray().map((table) => $(table).find('tr').toArray().map((row) =>
    $(row).children('td, th').toArray().map((cell) => ({
      text: normalize($(cell).text()),
      height: Number($(cell).attr('rowspan') ?? 1),
      width: Number($(cell).attr('colspan') ?? 1),
    }))));
}

function pmiTable(tables: ReturnType<typeof tableCells>, id: keyof typeof signatures, current: string) {
  const matches = tables.filter((table) => {
    const labels = new Set(table.flat().map((cell) => cell.text));
    return signatures[id].every((label) => labels.has(label));
  });
  if (matches.length !== 1) throw new Error(`Expected one ${id} table, found ${matches.length}`);
  const table = matches[0];
  const other = id === 'manufacturing_pmi_employment' ? '商务活动' : '生产';
  if (table.flat().some((c) => c.text === other)) throw new Error(`Ambiguous ${id} table`);
  const start = table.findIndex((row) => monthLabel.test(row[0]?.text));
  if (start < 1) throw new Error(`Missing header or periods in ${id}`);
  const width = table[start].length;
  const headers = table.slice(0, start);
  // A spanning cell occupies the same logical columns in every covered header row.
  const grid = headers.map(() => Array<string | undefined>(width).fill(undefined));
  headers.forEach((cells, y) => {
    let x = 0;
    for (const cell of cells) {
      while (grid[y][x] !== undefined) x++;
      if (![cell.width, cell.height].every((n) => Number.isInteger(n) && n > 0) ||
          x + cell.width > width || y + cell.height > start) throw new Error(`Invalid ${id} span`);
      for (let i = y; i < y + cell.height; i++) {
        for (let j = x; j < x + cell.width; j++) {
          if (grid[i][j] !== undefined) throw new Error(`Overlapping ${id} header`);
          grid[i][j] = cell.text;
        }
      }
    }
    if (grid[y].includes(undefined)) throw new Error(`Incomplete ${id} header`);
  });

  const rows = new Map<string, string[]>();
  for (const cells of table.slice(start)) {
    const date = cells[0]?.text;
    if (!monthLabel.test(date) || cells.length !== width || cells.some((c) => c.width !== 1 || c.height !== 1)) {
      throw new Error(`Misaligned ${id} row: ${date}`);
    }
    if (rows.has(date)) throw new Error(`Duplicate month in ${id}: ${date}`);
    rows.set(date, cells.map((cell) => cell.text));
  }
  if (!rows.has(current)) throw new Error(`Missing current month in ${id} table`);

  function column(name: string) {
    const leaf = grid[start - 1];
    const index = leaf.indexOf(name);
    if (index <= 0 || index !== leaf.lastIndexOf(name) || headers.flat().filter((c) => c.text === name).length !== 1) {
      throw new Error(`Missing or ambiguous ${id} field: ${name}`);
    }
    return (date: string) => {
      const value = rows.get(date)?.[index];
      if (!value || !/^\d{1,3}(?:\.\d+)?$/.test(value) || Number(value) > 100) {
        throw new Error(`Invalid ${id} ${name} cell for ${date}`);
      }
      return value;
    };
  }
  for (const name of signatures[id]) column(name);
  return { dates: rows.keys(), column };
}

export function parsePmi(original: Original, release: Release, content = readRelease(original, release)) {
  const { year, month } = pmiPeriod(release);
  const tables = tableCells(content);
  const result = [];
  for (const id of ['manufacturing_pmi_employment', 'nonmanufacturing_pmi_employment'] as const) {
    const table = pmiTable(tables, id, `${year}年${month}月`);
    const employment = table.column('从业人员');
    const field = id === 'manufacturing_pmi_employment' ? '制造业从业人员' : '从业人员';
    for (const date of table.dates) {
      const [, y, m] = monthLabel.exec(date)!.map(Number);
      if (y < 2023 || y * 12 + m > year * 12 + month) continue;
      const value = employment(date);
      result.push(makeRow(original, content, id, y, m, Number(value), `${date} ${field} ${value}`));
    }
  }
  return result;
}

function pmiPeriod(release: Pick<Release, 'title'>) {
  const title = pmiTitle.exec(release.title);
  if (!title) throw new Error('PMI title has no monthly period');
  return { year: Number(title[1]), month: Number(title[2]) };
}

const sectorLabels = {
  construction_pmi_activity: '建筑业商务活动指数',
  construction_pmi_orders: '建筑业新订单指数',
  construction_pmi_employment: '建筑业从业人员指数',
  services_pmi_activity: '服务业商务活动指数',
  services_pmi_orders: '服务业新订单指数',
  services_pmi_employment: '服务业从业人员指数',
} satisfies Partial<Record<ResearchSeries, string>>;

export function parseSectorPmi(original: Original, release: Pick<Release, 'title'>) {
  const content = readRelease(original, release);
  const { year, month } = pmiPeriod(release);
  const period = monthPeriod(year, month);
  const research = Object.entries(sectorLabels).flatMap(([id, label]) => {
    const match = exactMatch(content.text, new RegExp(`${label}为(\\d+(?:\\.\\d+)?)%`, 'gu'));
    return match ? [researchRow(original, content, id as keyof typeof sectorLabels, period, Number(match[1]), match[0])] : [];
  });
  const label = `${year}年${month}月`;
  const table = pmiTable(tableCells(content), 'manufacturing_pmi_employment', label);
  for (const [id, name] of [['manufacturing_pmi_production', '生产'], ['manufacturing_pmi_orders', '新订单']] as const) {
    const value = table.column(name)(label);
    research.push(researchRow(original, content, id, period, Number(value), `${label} ${name} ${value}`));
  }
  return research;
}
