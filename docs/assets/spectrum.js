const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const headerText = /[\p{L}_]/u;
const numberStart = /^(?:"\s*)?[+-]?(?:\d|\.\d|(?:nan|inf(?:inity)?)\b)/i;
const wavenumberUnit = /^1\s*\/\s*cm/i;
const headerSeparator = /[,，\t]/;

function columnsOf(line, delimiter) {
  const columns = delimiter ? line.split(delimiter) : line.trim().split(/\s+/);
  return columns.map(value => value.trim().replace(/^"([^"]*)"$/, '$1').trim());
}

function isHeader(line) {
  // Unit annotations can contain spaces, commas and numbers within a label.
  const labels = line.replace(/\([^()]*\)|\[[^\]]*\]/g, '');
  const columns = columnsOf(labels, headerSeparator.test(labels) ? headerSeparator : '');
  return columns.some(value => headerText.test(value)) &&
    columns.every(value => wavenumberUnit.test(value) || !numberStart.test(value));
}

export function parseSpectrum(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const firstRow = lines.findIndex(line => line.trim());
  const samples = [];
  let delimiter;

  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    if (index === firstRow && isHeader(line)) continue;

    delimiter ??= line.includes(',') ? ',' : line.includes('\t') ? '\t' : '';
    const columns = columnsOf(line, delimiter);

    const numbers = columns.map(Number);
    if (columns.length !== 2 || !columns.every(value => decimal.test(value)) || !numbers.every(Number.isFinite)) {
      throw new Error(`第 ${index + 1} 行应包含两列有限数字，依次为 Raman 位移和强度。`);
    }
    samples.push({ shift: numbers[0], intensity: numbers[1], line: index + 1 });
  }

  samples.sort((left, right) => left.shift - right.shift);
  for (let index = 1; index < samples.length; index += 1) {
    if (samples[index].shift === samples[index - 1].shift) {
      throw new Error(`第 ${samples[index].line} 行的波数 ${samples[index].shift} 重复出现。`);
    }
  }
  if (samples.length < 3) throw new Error('请导入至少 3 个不同波数的采样点。');

  const shifts = Float64Array.from(samples, sample => sample.shift);
  const intensities = Float64Array.from(samples, sample => sample.intensity);
  const [low, high] = extent(intensities);
  if (!Number.isFinite(shifts.at(-1) - shifts[0]) || !Number.isFinite(high - low)) {
    throw new Error('位移或强度的数值跨度过大，请检查文件中的单位和数值。');
  }
  return { shifts, intensities };
}

export function extent(values) {
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return [low, high];
}

export function nearestIndex(sorted, target) {
  let left = 0;
  let right = sorted.length - 1;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (sorted[middle] < target) left = middle + 1;
    else right = middle;
  }
  return left > 0 && target - sorted[left - 1] <= sorted[left] - target ? left - 1 : left;
}
