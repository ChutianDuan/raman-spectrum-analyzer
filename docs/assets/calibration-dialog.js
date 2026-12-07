import { correctedShift, fitCalibration } from './calibration.js';
import { formatShift } from './chart.js';
import { referenceBands } from './references.js';

export function setupCalibrationDialog(dialog, onApply) {
  const field = id => dialog.querySelector('#' + id);
  const form = field('calibration-form');
  const measured = field('measured-shift');
  const reference = field('reference-shift');
  const measuredPeaks = field('marked-peak');
  const library = field('library-peak');
  const error = field('calibration-error');
  const rows = field('calibration-points');
  const summary = field('calibration-fit');
  const apply = field('apply-calibration');
  const restore = field('restore-calibration');
  let proposed = null;
  let rawShifts;

  library.append(new Option('从参考峰库选填', ''));
  const groups = new Map();
  for (const band of referenceBands) {
    if (!groups.has(band.group)) {
      const group = document.createElement('optgroup');
      group.label = band.group;
      groups.set(band.group, group);
      library.append(group);
    }
    const name = formatShift(band.shift) + ' cm⁻¹ · ' + band.assignment;
    groups.get(band.group).append(new Option(name, String(band.shift)));
  }

  function showError(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }

  function renderFit() {
    rows.replaceChildren();
    summary.hidden = !proposed;
    apply.disabled = !proposed;
    if (!proposed) {
      const empty = rows.insertRow().insertCell();
      empty.colSpan = 5;
      empty.className = 'muted';
      empty.textContent = '添加实测波数和参考波数后，可预览校正结果。';
      return;
    }
    for (const [index, point] of proposed.points.entries()) {
      const row = rows.insertRow();
      row.insertCell().textContent = formatShift(point.measured);
      row.insertCell().textContent = formatShift(point.reference);
      row.insertCell().textContent = formatShift(correctedShift(point.measured, proposed));
      row.insertCell().textContent = formatShift(proposed.residuals[index]);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-button remove-point';
      remove.dataset.point = String(index);
      remove.textContent = '移除';
      remove.setAttribute('aria-label', '移除 ' + formatShift(point.measured) + ' cm⁻¹ 校正点');
      row.insertCell().append(remove);
    }
    const mode = proposed.points.length === 1 ? '整体平移' : '线性拟合';
    const scale = String(Number(proposed.slope.toPrecision(8)));
    const sign = proposed.intercept < 0 ? ' − ' : ' + ';
    const intercept = formatShift(Math.abs(proposed.intercept));
    summary.textContent = '预览 · ' + mode + ' · 校正波数 = ' + scale + ' × 实测波数' + sign + intercept +
      '。残差为校正值减参考值，拟合 RMSE 为 ' + formatShift(proposed.rmse) + ' cm⁻¹。';
  }

  function open(shifts, peaks, selectedIndex, currentFit) {
    rawShifts = shifts;
    form.reset();
    const placeholder = peaks.length ? '选择或直接输入实测波数' : '可直接输入实测波数';
    measuredPeaks.replaceChildren(new Option(placeholder, ''));
    measuredPeaks.disabled = !peaks.length;
    for (const peak of peaks) {
      measuredPeaks.append(new Option(formatShift(peak.shift) + ' cm⁻¹', String(peak.shift)));
    }
    const selected = peaks.find(peak => peak.index === selectedIndex);
    if (selected) {
      measured.value = selected.shift;
      measuredPeaks.value = measured.value;
    }
    restore.disabled = !currentFit;
    showError();
    renderFit();
    dialog.showModal();
    (selected ? reference : measured).focus();
  }

  function reset() {
    proposed = null;
    if (dialog.open) dialog.close();
  }

  measuredPeaks.addEventListener('change', () => { measured.value = measuredPeaks.value; });
  library.addEventListener('change', () => { reference.value = library.value; });
  measured.addEventListener('input', () => { measuredPeaks.value = ''; });
  reference.addEventListener('input', () => { library.value = ''; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const point = { measured: measured.valueAsNumber, reference: reference.valueAsNumber };
    try {
      proposed = fitCalibration([...(proposed?.points ?? []), point], rawShifts);
      form.reset();
      showError();
      renderFit();
      measured.focus();
    } catch (failure) {
      showError(failure.message);
    }
  });
  rows.addEventListener('click', event => {
    const button = event.target.closest('[data-point]');
    if (!button) return;
    const points = proposed.points.filter((_, index) => index !== Number(button.dataset.point));
    try {
      proposed = points.length ? fitCalibration(points, rawShifts) : null;
      showError();
      renderFit();
      measured.focus();
    } catch (failure) {
      showError(failure.message);
    }
  });
  apply.addEventListener('click', () => {
    if (!proposed) return;
    onApply(proposed);
    dialog.close();
  });
  restore.addEventListener('click', () => {
    onApply(null);
    dialog.close();
  });
  return { open, reset };
}
