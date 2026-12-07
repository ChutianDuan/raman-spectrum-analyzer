import assert from 'node:assert/strict';
import test from 'node:test';
import { correctedShift, fitCalibration } from '../docs/assets/calibration.js';
import { matchReferences } from '../docs/assets/references.js';

const shifts = Float64Array.of(600, 900, 1015, 1300, 1500, 1900, 2000);

test('one anchor shifts the entire axis and updates reference matching', () => {
  const fit = fitCalibration([{ measured: 1015, reference: 1001.4 }], shifts);
  assert.equal(fit.slope, 1);
  assert.equal(correctedShift(1015, fit), 1001.4);
  assert.ok(Math.abs(correctedShift(1300, fit) - 1286.4) < 1e-9);
  assert.equal(fit.rmse, 0);
  assert.deepEqual(matchReferences(1015), []);
  assert.match(matchReferences(correctedShift(1015, fit))[0].band.title, /聚苯乙烯/);
  assert.equal(correctedShift(1015, null), 1015);
  assert.equal(shifts[2], 1015);
});

test('two anchors fit scale and offset even when added in reverse order', () => {
  const fit = fitCalibration([
    { measured: 1500, reference: 1490 },
    { measured: 900, reference: 902 },
  ], shifts);
  assert.ok(Math.abs(fit.slope - 0.98) < 1e-12);
  assert.ok(Math.abs(fit.intercept - 20) < 1e-12);
  assert.ok(Math.abs(correctedShift(1300, fit) - 1294) < 1e-9);
  assert.ok(fit.rmse < 1e-9);
});

test('linear least squares uses all anchors and reports signed residuals', () => {
  const fit = fitCalibration([
    { measured: 1000, reference: 999 },
    { measured: 1100, reference: 1101 },
    { measured: 1200, reference: 1200 },
  ], shifts);
  assert.ok(Math.abs(fit.slope - 1.005) < 1e-12);
  assert.deepEqual(fit.residuals.map(value => Math.round(value * 1e8) / 1e8), [0.5, -1, 0.5]);
  assert.ok(Math.abs(fit.rmse - Math.sqrt(0.5)) < 1e-12);
});

test('rejects invalid, out-of-range, duplicated and order-reversing anchors', () => {
  const valid = { measured: 900, reference: 902 };
  assert.throws(() => fitCalibration([], shifts), /至少一个/);
  assert.throws(() => fitCalibration([{ ...valid, reference: Infinity }], shifts), /有效/);
  assert.throws(() => fitCalibration([{ ...valid, measured: 450 }], shifts), /当前光谱/);
  assert.throws(() => fitCalibration([valid, { ...valid, reference: 1000 }], shifts), /已被使用/);
  assert.throws(() => fitCalibration([valid, { measured: 1000, reference: 890 }], shifts), /递增/);
  assert.throws(() => fitCalibration([{ ...valid, reference: 1e30 }], shifts), /可用精度/);
});
