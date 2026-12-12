import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { datasetSchema, healthSchema } from '../../src/lib/market/schema';
import { dataFingerprint, healthFile, latestFile, manifestFile } from '../../scripts/publish';
import { observationsFile, readJson, writeJson } from '../../scripts/storage';
import { calibrationFile } from '../../scripts/indexing/calibrate';
import { calibrationFile as sectorFile, researchModelFile } from '../../scripts/indexing/multidimensional';
import { researchFile } from '../../scripts/research/publication';
import { releaseIndexFile, releaseIndexSchema } from '../../scripts/replay-history';

it('corrects only the selected evidence, repeats byte-for-byte and leaves files intact on failure',
  { timeout: 120_000 }, async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'pmi-repair-test-'));
    const path = (file: string) => join(cwd, file);
    const files = [observationsFile, latestFile, manifestFile, healthFile, calibrationFile, sectorFile,
      researchModelFile, researchFile, 'data/processed/backtest-v1.json', 'data/revisions/observations.json'];
    const snapshot = () => files.map((file) => readFileSync(path(file), 'utf8'));
    const tsx = execFileSync(process.execPath, ['-p', "require.resolve('tsx')"], { encoding: 'utf8' }).trim();
    const run = (script = 'scripts/correct-pmi.ts', option = '--apply') =>
      spawnSync(process.execPath, ['--import', tsx, resolve(script), option], { cwd, encoding: 'utf8', timeout: 50_000 });
    try {
      cpSync('data', path('data'), { recursive: true });
      cpSync('public/data', path('public/data'), { recursive: true });
      const expected = datasetSchema.parse(await readJson(latestFile));
      const wrong = structuredClone(expected);
      const march = wrong.series.find((r) => r.series_id === 'manufacturing_pmi_employment' &&
        r.observation_period.start === '2024-03-01')!;
      march.value = 53;
      march.evidence = '2024年3月 从业人员 53.0';
      const { dataset_version, generated_at, ...content } = wrong;
      wrong.dataset_version = dataFingerprint(content);
      const status = healthSchema.parse(await readJson(healthFile));
      await writeJson(path(healthFile), { ...status, dataset_version: wrong.dataset_version });
      await writeJson(path(latestFile), wrong);
      await writeJson(path(observationsFile), wrong.series);

      const corrected = run();
      expect(corrected.status, corrected.stderr).toBe(0);
      const actual = datasetSchema.parse(await readJson(path(latestFile)));
      expect({ ...actual, generated_at }).toEqual(expected);
      expect(actual.dataset_version).toBe(dataset_version);
      expect(await readJson(path(observationsFile))).toEqual(expected.series);
      for (const file of [healthFile, researchFile, researchModelFile, 'data/revisions/observations.json']) {
        expect(await readJson(path(file))).toEqual(await readJson(file));
      }
      const verified = snapshot();
      const repeat = run();
      expect(repeat.status, repeat.stderr).toBe(0);
      expect(snapshot()).toEqual(verified);
      const offline = run('scripts/fetch-data.ts', '--from-archive');
      expect(offline.status, offline.stderr).toBe(0);
      expect(snapshot()).toEqual(verified);

      // A different valid date can pass the schema. Raw replay must reject it after staging.
      const mistimed = structuredClone(actual);
      const issue = mistimed.series.find((r) => r.raw_sha256 === march.raw_sha256 && r.series_id === march.series_id)!;
      issue.published_at = '2024-03-31T02:00:00.000Z';
      await writeJson(path(latestFile), mistimed);
      await writeJson(path(observationsFile), mistimed.series);
      const beforeFailure = snapshot();
      const mismatch = run();
      expect(mismatch.status).toBe(1);
      expect(mismatch.stderr).toContain('does not reproduce from the original body');
      expect(snapshot()).toEqual(beforeFailure);
      await writeJson(path(latestFile), actual);
      await writeJson(path(observationsFile), actual.series);

      const ledger = releaseIndexSchema.parse(await readJson(path(releaseIndexFile)));
      delete ledger[march.raw_sha256];
      await writeJson(path(releaseIndexFile), ledger);
      const failed = run();
      expect(failed.status).toBe(1);
      expect(failed.stderr).toContain('Missing PMI release');
      expect(snapshot()).toEqual(verified);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
