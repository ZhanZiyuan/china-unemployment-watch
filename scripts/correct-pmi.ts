import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { datasetSchema, observationKey } from '../src/lib/market/schema';
import { backtest } from './indexing/backtest';
import { calibrationFile, pmiCalibration } from './indexing/calibrate';
import { buildResearchModels, calibrationFile as sectorCalibrationFile, researchModelFile } from './indexing/multidimensional';
import { coverageEnd, healthFile, latestFile, manifestFile, preparePublication, publishOffline } from './publish';
import { readRevisions, uniqueRows } from './quality';
import { releaseIndexFile, releaseIndexSchema, replayRelease } from './replay-history';
import { observationsFile, observationsSchema, readJson, writeAtomic, writeJson } from './storage';
import { validateData } from './validate-data';

const reportFile = 'data/processed/backtest-v1.json';
const outputs = [observationsFile, calibrationFile, sectorCalibrationFile, reportFile,
  researchModelFile, healthFile, latestFile, manifestFile];

async function rebuild() {
  const index = releaseIndexSchema.parse(await readJson(releaseIndexFile));
  const previous = datasetSchema.parse(await readJson(latestFile));
  const rows = observationsSchema.parse(await readJson(observationsFile));
  uniqueRows(rows);
  if (!isDeepStrictEqual(rows, previous.series)) throw new Error('Processed and published inputs disagree');
  let changed = 0;
  for (const row of rows) {
    if (row.series_id !== 'manufacturing_pmi_employment') continue;
    const release = index[row.raw_sha256];
    if (release?.kind !== 'nbs-pmi') throw new Error(`Missing PMI release: ${row.raw_sha256}`);
    const key = observationKey(row);
    const replayed = uniqueRows(await replayRelease(row.raw_sha256, release)).get(key);
    if (!replayed) throw new Error(`Missing archived period: ${key}`);
    if (row.value !== replayed.value) changed++;
    // Leave all provenance and revision links in place. preparePublication verifies
    // these against the body and checks both sides of every official revision.
    row.value = replayed.value;
    row.evidence = replayed.evidence;
  }
  await writeJson(observationsFile, rows);
  await writeJson(calibrationFile, pmiCalibration(rows));
  const { dataset } = await preparePublication(rows, await readRevisions(), coverageEnd(previous));
  if (!isDeepStrictEqual(dataset.coverage, previous.coverage)) throw new Error('Unexpected coverage change');
  await publishOffline(dataset);
  await writeJson(reportFile, backtest(rows));
  await writeJson(researchModelFile, await buildResearchModels(true));
  await validateData();
  console.log(`Changed ${changed} manufacturing employment values. ${previous.dataset_version} -> ${dataset.dataset_version}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--apply')) throw new Error('Usage: correct-pmi.ts [--apply]');
  const root = process.cwd();
  const stage = await mkdtemp(join(tmpdir(), 'employment-pmi-'));
  try {
    for (const folder of ['data/raw', 'data/metadata', 'data/revisions', 'data/processed', 'public/data']) {
      await cp(folder, join(stage, folder), { recursive: true });
    }
    process.chdir(stage);
    const saved = new Map<string, Buffer>();
    for (const file of outputs) saved.set(file, await readFile(file));
    await rebuild();
    process.chdir(root);

    const changes = new Map<string, Buffer>();
    for (const [file, before] of saved) {
      const after = await readFile(join(stage, file));
      if (!(await readFile(file)).equals(before)) throw new Error(`Concurrent change: ${file}`);
      if (!after.equals(before)) changes.set(file, after);
    }
    console.log(`${args.length ? 'Applying' : 'Previewing'} ${changes.size} files`, [...changes.keys()]);
    if (!args.length) return;
    const written = [];
    try {
      for (const [file, bytes] of changes) {
        await writeAtomic(file, bytes);
        written.push(file);
      }
    } catch (error) {
      for (const file of written.reverse()) await writeAtomic(file, saved.get(file)!);
      throw error;
    }
  } finally {
    process.chdir(root);
    await rm(stage, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
