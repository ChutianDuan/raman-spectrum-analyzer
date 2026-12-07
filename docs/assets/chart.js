import { correctedShift } from './calibration.js';
import { extent, nearestIndex } from './spectrum.js';

const blue = '#095bff';
const rawColor = '#bdccdf';
const baselineColor = '#97c3b4';
const legendStyle = { font: '12px system-ui, sans-serif', padding: 6, swatchWidth: 27, gap: 7, rowHeight: 20 };
const shiftFormat = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 6 });
const intensityFormat = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 4 });

export function formatShift(value) {
  return shiftFormat.format(value);
}

export function formatIntensity(value) {
  const magnitude = Math.abs(value);
  return magnitude > 0 && (magnitude < 0.001 || magnitude >= 1e6) ? value.toExponential(2) : intensityFormat.format(value);
}

function tickStep(span, count) {
  const ideal = span / count;
  const unit = 10 ** Math.floor(Math.log10(ideal));
  if (ideal <= 0 || unit <= 0) return span;
  const ratio = ideal / unit;
  const multiple = ratio < 1.5 ? 1 : ratio < 2.25 ? 2 : ratio < 3.5 ? 2.5 : ratio < 7 ? 5 : 10;
  return multiple * unit;
}

function ticksBetween(low, high, step) {
  const first = Math.ceil(low / step - 1e-10) * step;
  const ticks = [];
  for (let index = 0; index < 40; index += 1) {
    const value = first + index * step;
    if (value > high + step * 1e-9) break;
    ticks.push(Math.abs(value) < step * 1e-9 ? 0 : value);
  }
  return ticks;
}

function formatTick(value, step) {
  if (step < 1e-5 || Math.abs(value) >= 1e6) return value === 0 ? '0' : value.toExponential(1);
  const [coefficient, exponent] = step.toExponential(1).split('e');
  const digits = Math.max(0, (coefficient.endsWith('.0') ? 0 : 1) - Number(exponent));
  return value.toFixed(digits);
}

function intensityAxis(series) {
  let low = Infinity;
  let high = -Infinity;
  for (const { spectrum } of series) {
    const [minimum, maximum] = extent(spectrum.intensities);
    low = Math.min(low, minimum);
    high = Math.max(high, maximum);
  }
  if (low === high) {
    const padding = Math.max(1, Math.abs(high) * 0.05);
    low -= padding;
    high += padding;
  }
  const span = high - low;
  const step = tickStep(span, 9);
  const roundedLow = low < 0 && Math.abs(low) < step / 4 ? low - span * 0.005 : Math.floor(low / step) * step;
  const roundedHigh = Math.ceil((high + span * 0.035) / step) * step;
  return { low: roundedLow, high: roundedHigh, step };
}

function within(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function intersects(first, second) {
  const gap = 3;
  return first.left < second.left + second.width + gap &&
    first.left + first.width + gap > second.left &&
    first.top < second.top + second.height + gap &&
    first.top + first.height + gap > second.top;
}

function strokeSeries(context, { color, lineWidth, dash = [] }) {
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.setLineDash(dash);
  context.stroke();
}

export class SpectrumChart {
  constructor(canvas, tooltip) {
    this.canvas = canvas;
    this.tooltip = tooltip;
    this.context = canvas.getContext('2d');
    this.peaks = [];
    this.resizeObserver = new ResizeObserver(() => this.draw());
    this.resizeObserver.observe(canvas);
    canvas.addEventListener('pointermove', event => this.showTooltip(event));
    canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
  }

  update(raw, result, peaks, selected, showRaw, calibration) {
    if (raw !== this.raw) {
      this.fullRange = [raw.shifts[0], raw.shifts.at(-1)];
      this.view = this.fullRange.slice();
      this.tooltip.hidden = true;
    }
    if (calibration !== this.calibration) this.tooltip.hidden = true;
    this.calibration = calibration;
    this.raw = raw;
    const { processed, baseline } = result ?? {};
    this.main = processed ?? raw;
    this.peaks = peaks;
    this.selected = selected;

    this.series = [{ spectrum: this.main, label: processed ? 'Processed Spectrum' : 'Raw Spectrum', color: blue, lineWidth: 2.1 }];
    if (processed && showRaw) {
      this.series.push({ spectrum: raw, label: 'Raw Spectrum', color: rawColor, lineWidth: 1.4 });
      if (baseline) {
        this.series.push({ spectrum: baseline, label: 'Fitted Baseline', color: baselineColor, lineWidth: 1.5, dash: [5, 4] });
      }
    }
    this.draw();
  }

  exportPng() {
    this.draw();
    return new Promise((resolve, reject) => {
      this.canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('无法生成 PNG 图片。'));
      }, 'image/png');
    });
  }

  zoom(factor, focus) {
    const [start, end] = this.fullRange;
    const [low, high] = this.view;
    const fullWidth = end - start;
    const precision = 4 * Number.EPSILON * Math.max(Math.abs(start), Math.abs(end));
    const axisMagnitude = Math.max(Math.abs(correctedShift(start, this.calibration)), Math.abs(correctedShift(end, this.calibration)));
    const axisPrecision = 4 * Number.EPSILON * axisMagnitude / (this.calibration?.slope ?? 1);
    const minWidth = Math.min(fullWidth, Math.max(fullWidth / 64, precision, axisPrecision));
    const width = within((high - low) * factor, minWidth, fullWidth);
    if (width === fullWidth) {
      this.reset();
      return;
    }
    const center = focus ?? (low + (high - low) / 2);
    const left = within(center - width / 2, start, end - width);
    this.view = [left, left + width];
    this.tooltip.hidden = true;
    this.draw();
  }

  focusPeak(position) {
    const [low, high] = this.view;
    if (position < low || position > high) this.zoom(1, position);
  }

  reset() {
    this.view = this.fullRange.slice();
    this.tooltip.hidden = true;
    this.draw();
  }

  draw() {
    if (!this.main) return;

    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width <= 0 || height <= 0) return;

    const pixelRatio = window.devicePixelRatio || 1;
    const targetWidth = Math.round(width * pixelRatio);
    const targetHeight = Math.round(height * pixelRatio);
    if (this.canvas.width !== targetWidth) this.canvas.width = targetWidth;
    if (this.canvas.height !== targetHeight) this.canvas.height = targetHeight;

    const [xLow, xHigh] = this.view;
    const axisLow = correctedShift(xLow, this.calibration);
    const axisHigh = correctedShift(xHigh, this.calibration);
    const xAxis = { low: axisLow, high: axisHigh, step: tickStep(axisHigh - axisLow, width / 93) };
    const yAxis = intensityAxis(this.series);
    const [xStart, xEnd] = [62, width - 10];
    const [yStart, yEnd] = [16, height - 62];
    this.plot = { xStart, xEnd, yStart, yEnd, xLow, xHigh };
    const toX = shift => xStart + (shift - xLow) / (xHigh - xLow) * (xEnd - xStart);
    const toY = intensity => yEnd - (intensity - yAxis.low) / (yAxis.high - yAxis.low) * (yEnd - yStart);
    const context = this.context;
    context.resetTransform();
    context.fillStyle = '#fff';
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.scale(pixelRatio, pixelRatio);

    this.drawAxes(xAxis, yAxis, toY);
    context.save();
    context.beginPath();
    context.rect(xStart, yStart, xEnd - xStart, yEnd - yStart);
    context.clip();
    const [main, ...overlays] = this.series;
    for (const series of overlays) this.drawCurve(series, toX, toY);
    this.drawCurve(main, toX, toY);
    const legend = this.legendBounds();
    this.drawPeaks(toX, toY, legend);
    this.drawLegend(legend);
    context.restore();

    context.strokeStyle = '#252c3c';
    context.lineWidth = 1.1;
    context.beginPath();
    context.moveTo(xStart, yStart);
    context.lineTo(xStart, yEnd);
    context.lineTo(xEnd, yEnd);
    context.stroke();
  }

  drawAxes(xAxis, yAxis, toY) {
    const { xStart, xEnd, yStart, yEnd } = this.plot;
    const context = this.context;
    context.lineWidth = 1;
    context.strokeStyle = '#c4cfdf';
    context.strokeRect(xStart, yStart, xEnd - xStart, yEnd - yStart);

    context.font = '13px system-ui, sans-serif';
    context.fillStyle = '#171d2b';
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    for (const tick of ticksBetween(yAxis.low, yAxis.high, yAxis.step)) {
      const y = toY(tick);
      context.strokeStyle = '#eef3f9';
      context.beginPath();
      context.moveTo(xStart, y);
      context.lineTo(xEnd, y);
      context.stroke();
      context.strokeStyle = '#252c3c';
      context.beginPath();
      context.moveTo(xStart - 6, y);
      context.lineTo(xStart, y);
      context.stroke();
      context.fillText(formatTick(tick, yAxis.step), xStart - 11, y);
    }

    context.textAlign = 'center';
    context.textBaseline = 'top';
    for (const tick of ticksBetween(xAxis.low, xAxis.high, xAxis.step)) {
      const x = xStart + (tick - xAxis.low) / (xAxis.high - xAxis.low) * (xEnd - xStart);
      context.beginPath();
      context.moveTo(x, yEnd);
      context.lineTo(x, yEnd + 6);
      context.stroke();
      const label = formatTick(tick, xAxis.step);
      const halfWidth = context.measureText(label).width / 2;
      context.fillText(label, Math.min(this.canvas.clientWidth - halfWidth, x), yEnd + 9);
    }

    context.font = '600 15px system-ui, sans-serif';
    const axisTitle = this.calibration ? '校正后 Raman shift (cm⁻¹)' : 'Raman shift (cm⁻¹)';
    context.fillText(axisTitle, (xStart + xEnd) / 2, yEnd + 32);
    context.save();
    context.translate(4, (yStart + yEnd) / 2);
    context.rotate(-Math.PI / 2);
    context.fillText('Intensity (a.u.)', 0, 0);
    context.restore();
  }

  drawCurve(series, toX, toY) {
    const { shifts, intensities } = series.spectrum;
    const { xLow, xHigh } = this.plot;
    const start = Math.max(0, nearestIndex(shifts, xLow) - 1);
    const end = Math.min(shifts.length - 1, nearestIndex(shifts, xHigh) + 1);
    const context = this.context;
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(toX(shifts[start]), toY(intensities[start]));
    for (let index = start + 1; index <= end; index += 1) {
      context.lineTo(toX(shifts[index]), toY(intensities[index]));
    }
    strokeSeries(context, series);
  }

  legendBounds() {
    const { context, plot: { xEnd, yStart } } = this;
    const { font, padding, swatchWidth, gap, rowHeight } = legendStyle;
    context.font = font;
    const textWidth = Math.ceil(Math.max(...this.series.map(({ label }) => context.measureText(label).width)));
    const width = 2 * padding + swatchWidth + gap + textWidth;
    return { left: xEnd - width - 6, top: yStart + 5, width, height: 2 * padding + this.series.length * rowHeight };
  }

  drawLegend({ left, top, width, height }) {
    const { font, padding, swatchWidth, gap, rowHeight } = legendStyle;
    const context = this.context;
    context.fillStyle = 'rgb(255 255 255 / 94%)';
    context.strokeStyle = '#c9d4e2';
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(left, top, width, height, 4);
    context.fill();
    context.stroke();

    context.font = font;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillStyle = '#263653';
    const x = left + padding;
    for (const [index, series] of this.series.entries()) {
      const y = top + padding + (index + 0.5) * rowHeight;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + swatchWidth, y);
      strokeSeries(context, series);
      context.fillText(series.label, x + swatchWidth + gap, y);
    }
  }

  drawPeaks(toX, toY, legend) {
    const { xStart, xEnd, xLow, xHigh, yStart, yEnd } = this.plot;
    const context = this.context;
    const visiblePeaks = this.peaks.filter(peak => peak.shift >= xLow && peak.shift <= xHigh);
    const selected = visiblePeaks.find(peak => peak.index === this.selected);
    if (selected) {
      context.fillStyle = 'rgb(32 179 245 / 9%)';
      context.fillRect(toX(selected.shift) - 15, yStart, 30, yEnd - yStart);
    }

    for (const peak of visiblePeaks) {
      const x = toX(peak.shift);
      const y = toY(peak.intensity);
      context.strokeStyle = peak === selected ? '#00aabf' : '#18c4dc';
      context.setLineDash([4, 4]);
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, peak === selected ? yStart : y);
      context.lineTo(x, yEnd);
      context.stroke();
      context.setLineDash([]);
      context.beginPath();
      context.arc(x, y, peak === selected ? 5 : 4.2, 0, Math.PI * 2);
      context.fillStyle = 'white';
      context.fill();
      context.strokeStyle = blue;
      context.lineWidth = 2.6;
      context.stroke();
    }

    const occupied = [legend];
    const pinPositions = visiblePeaks.map(peak => toX(peak.shift));
    const withPriority = selected ? [selected, ...visiblePeaks.filter(peak => peak !== selected)] : visiblePeaks;
    context.font = '650 13px system-ui, sans-serif';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    for (const peak of withPriority) {
      const label = formatShift(correctedShift(peak.shift, this.calibration)) + ' cm⁻¹';
      const width = context.measureText(label).width + 12;
      const height = 24;
      const x = toX(peak.shift);
      const y = toY(peak.intensity);
      const right = x + 9;
      const left = x - width - 9;
      const candidates = [
        [right, y - 30], [left, y - 30], [right, y + 10], [left, y + 10],
        [right, y - 55], [left, y - 55],
      ];
      const bounds = candidates.map(([left, top]) => ({
        left: within(left, xStart + 3, xEnd - width - 3),
        top: within(top, yStart + 4, yEnd - height - 5),
        width,
        height,
      })).find(candidate => {
        if (!occupied.every(other => !intersects(candidate, other))) return false;
        const first = nearestIndex(pinPositions, candidate.left - 12);
        for (let index = first; index < pinPositions.length && pinPositions[index] <= candidate.left + width + 9; index += 1) {
          const pin = { left: pinPositions[index] - 6, top: toY(visiblePeaks[index].intensity) - 6, width: 12, height: 12 };
          if (intersects(candidate, pin)) return false;
        }
        return true;
      });
      if (!bounds) continue;
      occupied.push(bounds);
      context.fillStyle = '#edf5ff';
      context.strokeStyle = '#91b9ff';
      context.lineWidth = 1;
      context.beginPath();
      context.roundRect(bounds.left, bounds.top, width, height, 4);
      context.fill();
      context.stroke();
      context.fillStyle = '#0a327c';
      context.fillText(label, bounds.left + 6, bounds.top + height / 2);
    }
  }

  pointerSample(event) {
    if (!this.plot) return null;
    const { xStart, xEnd, yStart, yEnd, xLow, xHigh } = this.plot;
    const bounds = this.canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    if (x < xStart || x > xEnd || y < yStart || y > yEnd) return null;

    const shift = xLow + (x - xStart) / (xEnd - xStart) * (xHigh - xLow);
    const index = nearestIndex(this.main.shifts, shift);
    return { shift, index, x, y };
  }

  peakNear(pointer) {
    const { xStart, xEnd, xLow, xHigh } = this.plot;
    let distance = 15 * (xHigh - xLow) / (xEnd - xStart);
    let nearest = null;
    for (const peak of this.peaks) {
      const gap = Math.abs(peak.shift - pointer.shift);
      if (gap <= distance && peak.shift >= xLow && peak.shift <= xHigh) {
        distance = gap;
        nearest = peak;
      }
    }
    return nearest;
  }

  showTooltip(event) {
    const sample = this.pointerSample(event);
    this.tooltip.hidden = !sample;
    if (!sample) return;
    const { index, x, y } = sample;
    const measured = this.main.shifts[index];
    const displayShift = correctedShift(measured, this.calibration);
    const original = this.calibration ? '（实测 ' + formatShift(measured) + '）' : '';
    this.tooltip.textContent = formatShift(displayShift) + ' cm⁻¹' + original + ' · 强度 ' + formatIntensity(this.main.intensities[index]);
    const left = Math.min(x + 12, this.canvas.clientWidth - this.tooltip.offsetWidth - 4);
    this.tooltip.style.left = Math.max(4, left) + 'px';
    this.tooltip.style.top = Math.max(3, y - this.tooltip.offsetHeight - 8) + 'px';
  }
}
