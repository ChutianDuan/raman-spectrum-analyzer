import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeSpectrum, defaultSettings, smoothSignal, validateSettings } from '../docs/assets/analysis.js';
import { matchReferences, referenceBands, searchReferences } from '../docs/assets/references.js';
import { sampleSpectrum } from '../docs/assets/sample.js';
import { parseSpectrum } from '../docs/assets/spectrum.js';

test('imports quoted CSV with a UTF-8 BOM, sorts positions, and preserves measured intensities', () => {
  const spectrum = parseSpectrum('\uFEFF"Raman shift (cm-1)","Intensity"\r\n"602",-2.4e-2\r\n600,+.125\r\n601,3.0E+0');
  assert.deepEqual([...spectrum.shifts], [600, 601, 602]);
  assert.deepEqual([...spectrum.intensities], [0.125, 3, -0.024]);
});

test('imports tab-delimited data without a header and space-delimited data with labels', () => {
  for (const data of ['600\t0\n601\t.5\n602\t0', 'Raman shift (cm-1) Intensity (a.u.)\n600  0\n601 .5\n602   0']) {
    assert.deepEqual([...parseSpectrum(data).intensities], [0, 0.5, 0]);
  }
});

test('recognizes instrument labels and detects the delimiter from the first data row', () => {
  for (const [header, data] of [
    ['wave，intern', '602,0\n600,1\n601,.5'],
    ['wave,intern', '602 0\n600 1\n601 .5'],
    ['Wave number (cm -1) Count rate (a.u.)', '602\t0\n600\t1\n601\t.5'],
    ['光谱数据', '602,0\n600,1\n601,.5'],
  ]) {
    const spectrum = parseSpectrum(`\n${header}\n${data}`);
    assert.deepEqual([...spectrum.shifts], [600, 601, 602], header);
    assert.deepEqual([...spectrum.intensities], [1, 0.5, 0], header);
  }
});

test('only allows a text header on the first nonempty line', () => {
  const data = '600,0\n601,.5\n602,0';
  for (const invalidRow of ['600,', 'bad,1', '600e,1e', 'NaN,Infinity', '600,1e400']) {
    assert.throws(() => parseSpectrum(`\n${invalidRow}\n${data}`), /第 2 行/, invalidRow);
  }
  assert.throws(() => parseSpectrum(`\nwave,intern\n波数,强度\n${data}`), /第 3 行/);
});

test('reports physical line numbers for duplicates, missing columns, extra columns and invalid values', () => {
  assert.throws(() => parseSpectrum('x,y\n602,1\n\n600,2\n602,3'), /第 5 行.*重复/);
  for (const invalidRow of ['601,', '601,2,3', '601,NaN', '601,1e400']) {
    assert.throws(() => parseSpectrum(`x,y\n600,1\n\n${invalidRow}\n602,3`), /第 4 行/);
  }
  assert.throws(() => parseSpectrum('波数,强度\n600,0\n601,0'), /至少 3 个/);
});

test('smooths with a local polynomial at the center and edges', () => {
  const signal = Float64Array.from({ length: 41 }, (_, index) => 10 + index * 0.8 - index ** 2 * 0.1);
  const result = smoothSignal(signal, 11, 3);
  result.forEach((value, index) => assert.ok(Math.abs(value - signal[index]) < 1e-10));
});

test('detects the three example peaks after airPLS and SG with reference matches', () => {
  const raw = sampleSpectrum();
  const original = raw.intensities.slice();
  const result = analyzeSpectrum(raw, defaultSettings);
  assert.equal(result.baselineConverged, true);
  assert.deepEqual(result.peaks.map(peak => peak.shift), [1003, 1448, 1655]);
  const sampleAssignments = [1002, 1448, 1654];
  for (const [index, peak] of result.peaks.entries()) {
    assert.ok(matchReferences(peak.shift).some(match => match.band.shift === sampleAssignments[index]));
  }
  assert.deepEqual(raw.intensities, original);
  assert.ok(result.processed.intensities[0] < original[0] - 0.04);
});

test('returns the fitted baseline on the resampled grid in original intensity units', () => {
  const raw = parseSpectrum('600,100\n601,101\n604,120\n606,106\n608,108');
  const settings = { ...defaultSettings, peakMode: 'manual', smooth: false, window: 5, order: 1 };
  const result = analyzeSpectrum(raw, settings);
  const smoothed = analyzeSpectrum(raw, { ...settings, smooth: true });
  assert.deepEqual([...result.baseline.shifts], [600, 602, 604, 606, 608]);
  assert.deepEqual(smoothed.baseline, result.baseline);
  const resampled = [100, 101 + (120 - 101) / 3, 120, 106, 108];
  result.baseline.intensities.forEach((value, index) => {
    assert.ok(Math.abs(value + result.processed.intensities[index] - resampled[index]) < 1e-9);
  });
});

test('returns the constant baseline even when the spectrum is all zero', () => {
  for (const intensity of [0, -2]) {
    const raw = parseSpectrum(`600,${intensity}\n601,${intensity}\n602,${intensity}`);
    const result = analyzeSpectrum(raw, { ...defaultSettings, smooth: false });
    assert.deepEqual(result.baseline, raw);
    assert.deepEqual([...result.processed.intensities], [0, 0, 0]);
  }
});

test('analyzes irregular sampling on an equal grid and supports manual mode', () => {
  const raw = parseSpectrum('600,0\n601,2\n604,8\n606,12\n608,16');
  const result = analyzeSpectrum(raw, { ...defaultSettings, peakMode: 'manual', baseline: false, window: 5, order: 1 });
  assert.deepEqual([...result.processed.shifts], [600, 602, 604, 606, 608]);
  result.processed.intensities.forEach((value, index) => assert.ok(Math.abs(value - 4 * index) < 1e-10));
  assert.deepEqual(result.peaks, []);
  assert.equal(result.resampled, true);
  assert.equal(result.baseline, null);
});

test('reports no peaks in constant and baseline-only spectra', () => {
  for (const raw of [
    parseSpectrum('600,-1\n601,-1\n602,-1'),
    parseSpectrum('600,1\n601,2\n602,3'),
  ]) {
    assert.deepEqual(analyzeSpectrum(raw, { ...defaultSettings, window: 3, order: 1 }).peaks, []);
  }
});

test('evaluates prominence against local minima and emits one marker for a plateau', () => {
  const raw = parseSpectrum('600,0\n601,10\n602,9.3\n603,9.9\n604,0\n605,6\n606,6\n607,0');
  const result = analyzeSpectrum(raw, { ...defaultSettings, baseline: false, smooth: false });
  assert.deepEqual(result.peaks.map(peak => peak.shift), [601, 605]);
  assert.ok(matchReferences(1011).some(match => match.band.shift === 1003 && match.distance === 8));
  assert.deepEqual(matchReferences(1012), []);
});

test('finds overlapping assignments in distance order and searches the expanded library', () => {
  assert.ok(referenceBands.length >= 30);
  assert.deepEqual(matchReferences(1001.4).map(match => match.band.shift), [1001.4, 1002, 1003]);
  assert.ok(searchReferences('聚苯乙烯').some(band => band.shift === 1602.3));
  assert.equal(searchReferences('520.7')[0].shift, 520.45);
  assert.equal(searchReferences('calcite 1086')[0].shift, 1086);
  assert.deepEqual(searchReferences('不存在的峰'), []);
});

test('finds distinct chemical samples by name or alias and retains overlapping peaks', () => {
  assert.deepEqual(searchReferences('Ethanol').map(band => band.shift), [883, 1052, 1096, 1276, 1454, 2929]);
  assert.deepEqual(searchReferences('DMSO 1044').map(band => band.shift), [1044]);
  assert.deepEqual(searchReferences('PET').map(band => band.shift), [1614, 1728]);
  assert.equal(matchReferences(2253)[0].band.assignment, '乙腈参考峰');
  assert.deepEqual(matchReferences(1452).filter(match => match.distance === 0).map(match => match.band.assignment),
    ['甲醇参考峰', '异丙醇参考峰']);
});

test('validates SG constraints and allows short spectra when smoothing is disabled', () => {
  assert.throws(() => validateSettings({ ...defaultSettings, window: 4 }, 9), /奇数/);
  assert.throws(() => validateSettings({ ...defaultSettings, order: 3, window: 3 }, 9), /小于窗口/);
  assert.throws(() => validateSettings({ ...defaultSettings, threshold: 1.1 }, 20), /峰阈值/);
  assert.doesNotThrow(() => validateSettings({ ...defaultSettings, smooth: false }, 3));
});
