import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { datasetSchema, manifestSchema } from '../../src/lib/market/schema';

const locales = {
  en: 'China Employment Watch',
  ja: '中国雇用ウォッチ',
  'zh-CN': '中国就业市场观察',
  'zh-TW': '中國就業市場觀察',
};

for (const [locale, title] of Object.entries(locales)) {
  test(`serves localized dashboard and metadata for ${locale}`, async ({ page }) => {
    await page.goto('/' + locale);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page).toHaveTitle(title);
    await expect(page.getByTestId('official-chart').locator('.recharts-line').first()).toBeVisible();
  });
}

test('negotiates the browser language, keeps the current page and follows the system theme', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'ja-JP', colorScheme: 'dark' });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page).toHaveURL(/\/ja$/);
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: '表示テーマを切り替え' }).click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.goto('/ja?source=test#pmi-chart');
    const language = page.getByRole('button', { name: '言語' });
    await expect(language.locator('svg.lucide-languages')).toBeVisible();
    await language.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemradio')).toHaveText(['English', '日本語', '简体中文', '繁體中文']);
    await expect(page.getByRole('menuitemradio', { name: '日本語' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('menuitemradio', { name: '繁體中文' }).click();
    await expect(page).toHaveURL(/\/zh-TW\?source=test#pmi-chart$/);
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  } finally {
    await context.close();
  }

  const unmatched = await browser.newContext({ locale: 'fr-FR' });
  try {
    const page = await unmatched.newPage();
    await page.goto('/');
    await expect(page).toHaveURL(/\/zh-CN$/);
  } finally {
    await unmatched.close();
  }
});

test('orders the theme, language and GitHub icons from left to right on desktop', async ({ page }) => {
  await page.goto('/en');
  const header = page.getByRole('banner');
  const theme = await header.getByRole('button', { name: 'Toggle color theme' }).boundingBox();
  const language = await header.getByRole('button', { name: 'Language' }).boundingBox();
  const githubLink = header.getByRole('link', { name: 'GitHub repository' });
  const github = await githubLink.boundingBox();
  if (!theme || !language || !github) throw new Error('Header controls are not visible');
  expect(theme.x + theme.width).toBeLessThanOrEqual(language.x);
  expect(language.x + language.width).toBeLessThanOrEqual(github.x);
  await expect(githubLink).toHaveAttribute('href', 'https://github.com/ZhanZiyuan/china-unemployment-watch');
});

test('reads the localized version manifest and downloads the matching publication', async ({ page, request }) => {
  const response = await request.get('/data/manifest.json');
  expect(response.ok()).toBe(true);
  const manifest = manifestSchema.parse(await response.json());
  await page.goto('/zh-CN');
  const trigger = page.getByRole('button', { name: '版本清单' });
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: '版本清单' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(manifest.dataset_version, { exact: true })).toBeVisible();
  await expect(dialog.getByText(manifest.algorithm_version, { exact: true })).toBeVisible();
  await expect(dialog.getByText(manifest.sha256, { exact: true })).toBeVisible();

  const [manifestDownload] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('link', { name: '下载清单 JSON' }).click(),
  ]);
  expect(manifestDownload.suggestedFilename()).toBe('manifest.json');
  expect(await readFile(await manifestDownload.path())).toEqual(await response.body());
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(/\/zh-CN$/);

  const [datasetDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: '下载 JSON', exact: true }).click(),
  ]);
  expect(datasetDownload.suggestedFilename()).toBe('latest.json');
  const bytes = await readFile(await datasetDownload.path());
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.sha256);
  const dataset = datasetSchema.parse(JSON.parse(bytes.toString()));
  expect(dataset.dataset_version).toBe(manifest.dataset_version);
  const status = await request.get(manifest.health);
  expect((await status.json()).dataset_version).toBe(dataset.dataset_version);
  for (const [month, value] of [['2024-03', 48.1], ['2026-10', 48.4], ['2026-11', 48.3]] as const) {
    const rows = dataset.series.filter((r) => r.series_id === 'manufacturing_pmi_employment' &&
      r.observation_period.start === month + '-01');
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe(value);
  }
});

for (const [locale, from, to, label] of [
  ['zh-CN', '开始日期', '结束日期', '制造业 PMI 从业人员'],
  ['en', 'Start date', 'End date', 'Manufacturing PMI employment'],
]) {
  test(`shows the original manufacturing employment reading and source in ${locale}`, async ({ page }) => {
    await page.goto('/' + locale);
    const pmi = page.getByTestId('pmi-chart');
    await pmi.getByLabel(from).fill('2024-03-31');
    await pmi.getByLabel(to).fill('2024-03-31');
    const row = pmi.getByRole('listitem').filter({ hasText: new RegExp('^' + label) });
    await expect(row.locator('strong')).toContainText('48.1');
    await expect(row.getByRole('link')).toHaveAttribute('href', 'https://www.stats.gov.cn/zwfwck/sjfb/202404/t20240411_1948446.html');
  });
}

test('zooms from full coverage to one exact day without changing other charts', async ({ page, request }) => {
  await page.goto('/en');
  const official = page.getByTestId('official-chart');
  const pmi = page.getByTestId('pmi-chart');
  const from = official.getByLabel('Start date');
  const to = official.getByLabel('End date');
  const last = await to.inputValue();
  await expect(from).toHaveValue('2023-01-01');
  await official.getByRole('button', { name: 'Zoom in' }).click();
  await expect(from).not.toHaveValue('2023-01-01');
  await expect(pmi.getByLabel('Start date')).toHaveValue('2023-01-01');
  await official.getByRole('button', { name: 'Zoom out' }).click();
  await official.getByRole('button', { name: 'Reset' }).click();
  // The shared axis can extend past either unemployment series when PMI arrives first.
  const { series } = datasetSchema.parse(await (await request.get('/data/latest.json')).json());
  const rates = series.filter((r) => r.source_id === 'nbs-labour' && r.value !== null);
  const cities = new Set(rates.filter((r) => r.series_id === 'city_unemployment').map((r) => r.observation_period.end));
  const shared = rates.findLast((r) => r.series_id === 'urban_unemployment' && cities.has(r.observation_period.end));
  if (!shared) throw new Error('No shared unemployment period');
  if (!rates.some((r) => r.observation_period.end === last)) {
    await from.fill(last);
    await expect(official.getByRole('status')).toHaveText('No observations in this date range.');
  }
  const day = shared.observation_period.end;
  await from.fill(day);
  await to.fill(day);
  await expect(from).toHaveValue(day);
  await expect(to).toHaveValue(day);
  await expect(official.getByRole('listitem')).toHaveCount(2);
  const toggle = official.getByRole('button', { name: 'National urban unemployment' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(official.getByRole('listitem')).toHaveCount(1);

  await official.getByRole('button', { name: 'Reset' }).click();
  await from.fill('2025-02-13');
  await to.fill('2025-02-13');
  await expect(official.getByRole('status')).toHaveText('No observations in this date range.');
  await expect(pmi.getByLabel('End date')).toHaveValue(last);
});

test('shows a source-linked tooltip and supports a brush drag', async ({ page }) => {
  await page.goto('/en');
  const chart = page.getByTestId('official-chart');
  const main = chart.locator('.recharts-line-dot').last();
  await main.hover();
  await expect(chart.getByRole('link', { name: 'Original release' }).first()).toBeVisible();
  const handle = chart.getByRole('slider', { name: 'Drag to change date range' }).first();
  const box = await handle.boundingBox();
  if (!box) throw new Error('Brush handle is not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(chart.getByLabel('Start date')).not.toHaveValue('2023-01-01');
});

test.describe('touch viewport', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('fits the language menu and switches locale at narrow phone width', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 664 });
    await page.goto('/en');
    const trigger = page.getByRole('button', { name: 'Language' });
    const button = await trigger.boundingBox();
    expect(button?.width).toBeGreaterThanOrEqual(44);
    await trigger.tap();
    const menu = await page.getByRole('menu').boundingBox();
    if (!menu) throw new Error('Language menu is not visible');
    expect(menu.x).toBeGreaterThanOrEqual(0);
    expect(menu.x + menu.width).toBeLessThanOrEqual(320);
    await page.getByRole('menuitemradio', { name: '简体中文' }).tap();
    await expect(page).toHaveURL(/\/zh-CN$/);
  });

  test('fits the version manifest on a narrow phone and closes on touch', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/zh-CN');
    const trigger = page.getByRole('button', { name: '版本清单' });
    await trigger.tap();
    const dialog = page.getByRole('dialog', { name: '版本清单' });
    const box = await dialog.boundingBox();
    if (!box) throw new Error('Version manifest is not visible');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.y + box.height).toBeLessThanOrEqual(568);
    await expect(dialog.getByRole('link', { name: '下载清单 JSON' })).toBeVisible();
    await dialog.getByRole('button', { name: '关闭' }).tap();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('fits the dashboard on mobile and shows a touched observation', async ({ page }) => {
    await page.goto('/en');
    const chart = page.getByTestId('official-chart');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await chart.locator('.recharts-line-dot').last().tap();
    await expect(chart.getByRole('link', { name: 'Original release' }).first()).toBeVisible();
    await chart.getByRole('button', { name: 'Zoom in' }).tap();
    await expect(chart.getByLabel('Start date')).not.toHaveValue('2023-01-01');
  });
});
