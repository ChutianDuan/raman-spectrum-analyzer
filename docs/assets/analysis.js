import { extent } from './spectrum.js';

export const defaultSettings = Object.freeze({
  baseline: true,
  smooth: true,
  match: true,
  peakMode: 'automatic',
  window: 11,
  order: 3,
  threshold: 0.08,
});

export function validateSettings(settings, count) {
  if (settings.smooth) {
    const { window, order } = settings;
    const maxWindow = Math.min(101, count % 2 === 0 ? count - 1 : count);
    if (!Number.isInteger(window) || window < 3 || window > maxWindow || window % 2 === 0) {
      throw new Error(`SG 窗口应为 3 至 ${maxWindow} 之间的奇数。`);
    }
    if (!Number.isInteger(order) || order < 0 || order > 5 || order >= window) {
      throw new Error('SG 多项式阶数应为 0 至 5 的整数，并小于窗口大小。');
    }
  }
  if (settings.peakMode === 'automatic' && (!Number.isFinite(settings.threshold) || settings.threshold < 0 || settings.threshold > 1)) {
    throw new Error('峰阈值应在 0 至 1 之间。');
  }
}

function uniformSpectrum(spectrum) {
  const { shifts, intensities } = spectrum;
  const count = shifts.length;
  const start = shifts[0];
  const end = shifts[count - 1];
  const step = (end - start) / (count - 1);
  const uniform = shifts.every((shift, index) => index === 0 || Math.abs((shift - shifts[index - 1]) / step - 1) <= 1e-6);
  if (uniform) return spectrum;

  const grid = new Float64Array(count);
  const signal = new Float64Array(count);
  let right = 1;
  for (let index = 0; index < count; index += 1) {
    const shift = index === count - 1 ? end : start + index * step;
    if (index > 0 && shift <= grid[index - 1]) throw new Error('波数之间的间距太小，无法建立等距采样网格。');
    while (shifts[right] < shift) right += 1;
    const fraction = (shift - shifts[right - 1]) / (shifts[right] - shifts[right - 1]);
    grid[index] = shift;
    signal[index] = intensities[right - 1] * (1 - fraction) + intensities[right] * fraction;
  }
  return { shifts: grid, intensities: signal };
}

function secondDifferencePenalty(count, strength) {
  const main = new Float64Array(count);
  const first = new Float64Array(count);
  const second = new Float64Array(count);
  for (let index = 0; index < count - 2; index += 1) {
    main[index] += strength;
    main[index + 1] += 4 * strength;
    main[index + 2] += strength;
    first[index + 1] -= 2 * strength;
    first[index + 2] -= 2 * strength;
    second[index + 2] += strength;
  }
  return { main, first, second };
}

function solveBaseline(signal, weights, penalty) {
  const count = signal.length;
  const diagonal = new Float64Array(count);
  const first = new Float64Array(count);
  const second = new Float64Array(count);
  const solution = new Float64Array(count);

  // W + λDᵀD is pentadiagonal. Factor only the diagonal and its two lower bands.
  for (let index = 0; index < count; index += 1) {
    let value = weights[index] * signal[index];
    if (index >= 2) {
      second[index] = penalty.second[index] / diagonal[index - 2];
      value -= second[index] * solution[index - 2];
    }
    if (index >= 1) {
      first[index] = (penalty.first[index] - second[index] * first[index - 1]) / diagonal[index - 1];
      value -= first[index] * solution[index - 1];
    }
    const pivot = penalty.main[index] + weights[index] - first[index] ** 2 - second[index] ** 2;
    if (!(pivot > 0)) throw new Error('airPLS 基线拟合数值不稳定，可关闭去基线后重新分析。');
    diagonal[index] = Math.sqrt(pivot);
    solution[index] = value / diagonal[index];
  }
  for (let index = count - 1; index >= 0; index -= 1) {
    let value = solution[index];
    if (index + 1 < count) value -= first[index + 1] * solution[index + 1];
    if (index + 2 < count) value -= second[index + 2] * solution[index + 2];
    solution[index] = value / diagonal[index];
  }
  return solution;
}

function removeBaseline(signal) {
  if (signal.every(value => value === signal[0])) {
    return { values: new Float64Array(signal.length), baseline: signal, converged: true };
  }
  const penalty = secondDifferencePenalty(signal.length, 1e6);
  const weights = new Float64Array(signal.length).fill(1);
  const signalNorm = signal.reduce((sum, value) => sum + Math.abs(value), 0);
  let baseline;
  let residual;

  for (let iteration = 1; iteration <= 50; iteration += 1) {
    baseline = solveBaseline(signal, weights, penalty);
    residual = signal.map((value, index) => value - baseline[index]);
    const negativeNorm = residual.reduce((sum, value) => sum - Math.min(value, 0), 0);
    if (negativeNorm <= 1e-3 * signalNorm) return { values: residual, baseline, converged: true };

    let maxWeight = 1;
    for (const [index, value] of residual.entries()) {
      weights[index] = value < 0 ? Math.exp(Math.min(40, -iteration * value / negativeNorm)) : 0;
      maxWeight = Math.max(maxWeight, weights[index]);
    }
    // Positive endpoint weights anchor the affine null space of the difference penalty.
    weights[0] = maxWeight;
    weights[weights.length - 1] = maxWeight;
  }
  return { values: residual, baseline, converged: false };
}

export function smoothSignal(signal, window, order) {
  const half = (window - 1) / 2;
  const basis = [];
  for (let degree = 0; degree <= order; degree += 1) {
    const term = Float64Array.from({ length: window }, (_, index) => ((index - half) / half) ** degree);
    for (const direction of basis) {
      const projection = term.reduce((sum, value, index) => sum + value * direction[index], 0);
      for (let index = 0; index < window; index += 1) term[index] -= projection * direction[index];
    }
    const length = Math.hypot(...term);
    basis.push(term.map(value => value / length));
  }

  // The projection rows give the center filter and the one-sided fits at both edges.
  const kernels = Array.from({ length: window }, (_, row) =>
    Float64Array.from({ length: window }, (_, column) =>
      basis.reduce((sum, term) => sum + term[row] * term[column], 0)));
  return signal.map((_, index) => {
    const left = Math.max(0, Math.min(index - half, signal.length - window));
    const kernel = kernels[index - left];
    return kernel.reduce((sum, coefficient, offset) => sum + coefficient * signal[left + offset], 0);
  });
}

function firstHigherSamples(values, direction) {
  const result = new Int32Array(values.length);
  const leftToRight = direction === 1;
  const stack = [];
  for (let index = leftToRight ? 0 : values.length - 1; index >= 0 && index < values.length; index += direction) {
    while (stack.length && values[stack.at(-1)] <= values[index]) stack.pop();
    result[index] = stack.at(-1) ?? (leftToRight ? -1 : values.length);
    stack.push(index);
  }
  return result;
}

function rangeMinimum(values) {
  const size = values.length;
  const tree = new Float64Array(2 * size);
  tree.set(values, size);
  for (let index = size - 1; index > 0; index -= 1) {
    tree[index] = Math.min(tree[2 * index], tree[2 * index + 1]);
  }
  // Query [start, end) in logarithmic time, even for spectra with repeated equal-height peaks.
  return (start, end) => {
    let minimum = Infinity;
    for (let left = start + size, right = end + size; left < right; left = Math.floor(left / 2), right = Math.floor(right / 2)) {
      if (left % 2) minimum = Math.min(minimum, tree[left++]);
      if (right % 2) minimum = Math.min(minimum, tree[--right]);
    }
    return minimum;
  };
}

export function peakAt(spectrum, index) {
  return { index, shift: spectrum.shifts[index], intensity: spectrum.intensities[index] };
}

function findPeaks(spectrum, threshold, noiseFloor) {
  const values = spectrum.intensities;
  const [low, high] = extent(values);
  if (high - low <= noiseFloor) return [];
  const requiredProminence = Math.max((high - low) * threshold, noiseFloor);
  const leftHigher = firstHigherSamples(values, 1);
  const rightHigher = firstHigherSamples(values, -1);
  const minimum = rangeMinimum(values);
  const peaks = [];

  for (let start = 1; start < values.length - 1; start += 1) {
    if (values[start] <= values[start - 1]) continue;
    let end = start;
    while (end + 1 < values.length && values[end + 1] === values[start]) end += 1;
    if (end + 1 < values.length && values[end + 1] < values[start]) {
      const index = Math.floor((start + end) / 2);
      const contour = Math.max(minimum(leftHigher[index] + 1, index), minimum(index + 1, rightHigher[index]));
      if (values[index] - contour >= requiredProminence) peaks.push(peakAt(spectrum, index));
    }
    start = end;
  }
  return peaks;
}

export function analyzeSpectrum(raw, settings) {
  validateSettings(settings, raw.shifts.length);
  const spectrum = settings.baseline || settings.smooth ? uniformSpectrum(raw) : raw;
  const [low, high] = extent(spectrum.intensities);
  const magnitude = Math.max(Math.abs(low), Math.abs(high));
  let intensities = spectrum.intensities;
  // An all-zero spectrum skips the fit and is its own baseline.
  let baseline = settings.baseline ? spectrum : null;
  let baselineConverged = true;

  if (magnitude > 0 && (settings.baseline || settings.smooth)) {
    intensities = intensities.map(value => value / magnitude);
    if (settings.baseline) {
      const corrected = removeBaseline(intensities);
      intensities = corrected.values;
      baseline = { shifts: spectrum.shifts, intensities: corrected.baseline.map(value => value * magnitude) };
      baselineConverged = corrected.converged;
    }
    if (settings.smooth) intensities = smoothSignal(intensities, settings.window, settings.order);
    intensities = intensities.map(value => value * magnitude);
  }
  const [minimum, maximum] = extent(intensities);
  if (!Number.isFinite(maximum - minimum) || (baseline && !baseline.intensities.every(Number.isFinite))) {
    throw new Error('处理后的强度超出数值范围，请检查输入光谱。');
  }

  const processed = { shifts: spectrum.shifts, intensities };
  const noiseFloor = settings.baseline ? magnitude * 1e-8 : 0;
  const peaks = settings.peakMode === 'automatic' ? findPeaks(processed, settings.threshold, noiseFloor) : [];
  return { processed, baseline, peaks, baselineConverged, resampled: spectrum !== raw };
}
