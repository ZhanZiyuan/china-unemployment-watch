import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pmiCalibration } from '../../scripts/indexing/calibrate';
import { backtest } from '../../scripts/indexing/backtest';
import { calibrate, calibrationSchema, experimentalIndices, makeShadowIndex, standardize } from '../../scripts/indexing/model';
import { observationsSchema } from '../../scripts/storage';

const rows = observationsSchema.parse(JSON.parse(readFileSync('data/processed/observations.json', 'utf8')));
const calibration = calibrationSchema.parse(JSON.parse(readFileSync('data/metadata/pmi-calibration-v1.json', 'utf8')));

it('requires sufficient finite observations and nonzero MAD', () => {
  expect(calibrate([0, 1, 2])).toBeNull();
  expect(calibrate(Array.from({ length: 20 }, () => 2))).toBeNull();
  expect(calibrate([0, 1, Infinity], 3)).toBeNull();
  const fit = calibrate([0, 1, 2], 3);
  expect(fit).toEqual({ median: 1, scale: 1.4826, n: 3 });
  expect(standardize(999, fit!)).toBe(5);
});

it('retains earlier scores when later observations arrive and requires both categories', () => {
  const all = experimentalIndices(rows, calibration);
  const cutoff = '2025-01-01';
  const prior = experimentalIndices(rows.filter((r) => r.observation_period.start < cutoff), calibration);
  const demand = all.find((index) => index.id === 'employment_demand')!;
  expect(demand.values.filter((r) => r.observation_period.start < cutoff)).toEqual(prior.find((index) => index.id === 'employment_demand')!.values);
  expect(all.find((index) => index.id === 'shadow_pressure')).toMatchObject({ values: [], status: 'insufficient_data' });
  expect(makeShadowIndex([demand.values[0]], [demand.values[1]])).toEqual([]);
  expect(makeShadowIndex([demand.values[0]], [demand.values[0]])[0].value).toBe(0);
});

it('keeps earlier pseudo-real-time forecasts unchanged after adding future samples', () => {
  const cutoff = '2026-01-01';
  const past = backtest(rows.filter((r) => r.observation_period.start < cutoff));
  const all = backtest(rows);
  expect(past.predictions.length).toBeGreaterThan(0);
  expect(past.predictions).toEqual(all.predictions.filter((row) => row.month < cutoff));
  expect(all.shadow_pressure.folds).toBe(0);
});

it('reconstructs the frozen 24-month manufacturing inputs in both calibrations', () => {
  expect(pmiCalibration(rows)).toEqual(calibration);
  const sector = JSON.parse(readFileSync('data/metadata/multidimensional-calibration-v1.json', 'utf8'));
  const parameters = calibration.manufacturing_pmi_employment;
  expect(parameters).toMatchObject({ median: 48.1, n: 24 });
  expect(parameters.scale).toBeCloseTo(0.14826, 10);
  expect(sector.parameters.manufacturing_pmi_employment).toEqual(parameters);
});

it('reproduces the correction snapshot on the original twenty forecast months', () => {
  const corrected = backtest(rows.filter((row) => row.publication_date <= '2026-12-12'));
  expect(corrected).toEqual(JSON.parse(readFileSync('data/processed/backtest-v1.json', 'utf8')));
  const months = ['2024-11', '2024-12', ...[2025, 2026].flatMap((year) =>
    Array.from({ length: year === 2025 ? 10 : 8 }, (_, i) => `${year}-${String(i + 3).padStart(2, '0')}`))];
  expect(corrected.predictions.map((fold) => fold.month.slice(0, 7))).toEqual(months);
  expect(corrected.metrics.equal.mae).toBeCloseTo(0.0963, 4);
  expect(corrected.metrics.persistence.mae).toBeCloseTo(0.1, 8);
  expect(corrected.predictions.filter(({ models, actual, previous }) =>
    Math.abs(models.equal.prediction - actual) < Math.abs(previous - actual))).toHaveLength(9);
});
