export const sampleName = 'sample_raman_spectrum.csv';

const bands = [
  [1003, 0.837, 11, 0.65], [1448, 0.685, 13, 0.60], [1655, 0.759, 13, 0.65],
  [670, 0.021, 10, 0.30], [734, 0.024, 11, 0.30], [833, 0.035, 12, 0.30],
  [893, 0.053, 8, 0.30], [1148, 0.039, 11, 0.40], [1167, 0.042, 7, 0.40],
  [1267, 0.060, 7, 0.30], [1305, 0.044, 9, 0.40], [1513, 0.036, 12, 0.40],
  [1558, 0.056, 8, 0.40], [1775, 0.055, 8, 0.40], [1879, 0.027, 10, 0.30],
];

export function sampleSpectrum() {
  const shifts = Float64Array.from({ length: 1401 }, (_, index) => 600 + index);
  const intensities = shifts.map(shift => {
    const background = 0.06 + 0.00004 * (shift - 600) + 0.02 * Math.exp(-(((shift - 1320) / 400) ** 2));
    const signal = bands.reduce((sum, [center, height, width, lorentzFraction]) => {
      const offset = (shift - center) / width;
      return sum + height * (lorentzFraction / (1 + offset ** 2) + (1 - lorentzFraction) * Math.exp(-0.5 * offset ** 2));
    }, 0);
    return background + signal + 0.002 * (Math.sin(shift * 0.73) + Math.sin(shift * 0.08));
  });
  return { shifts, intensities };
}
