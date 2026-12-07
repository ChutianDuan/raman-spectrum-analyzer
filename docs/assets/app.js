import { defaultSettings, peakAt, validateSettings } from './analysis.js';
import { setupCalibrationDialog } from './calibration-dialog.js';
import { correctedShift } from './calibration.js';
import { SpectrumChart, formatIntensity, formatShift } from './chart.js';
import { matchReferences, searchReferences } from './references.js';
import { sampleName, sampleSpectrum } from './sample.js';
import { parseSpectrum } from './spectrum.js';
import { initializeUsageStatistics, recordCompletedAnalysis } from './usage-statistics.js';

const byId = id => document.getElementById(id);
const peaksBody = byId('peaks-body');
const form = byId('settings-form');
const fileInput = byId('spectrum-file');
const dropZone = byId('drop-zone');
const chartCanvas = byId('chart');
const chart = new SpectrumChart(chartCanvas, byId('chart-tooltip'));
const showRaw = byId('show-raw');
const exportImage = byId('export-image');
const modeSwitch = byId('mode-switch');
const runButton = byId('run-analysis');
const draft = { ...defaultSettings };
const numericFields = {
  window: byId('sg-window'),
  order: byId('sg-order'),
  threshold: byId('peak-threshold'),
};
const optionButtons = [...form.querySelectorAll('[data-option]')];
const modeButtons = [...form.querySelectorAll('[data-mode]')];

const state = {
  raw: null,
  uploaded: false,
  result: null,
  applied: null,
  peaks: [],
  selected: null,
  tool: 'select',
  calibration: null,
};
let runningWorker = null;
let isReading = false;
let fileRequest = 0;

const svgNamespace = 'http://www.w3.org/2000/svg';
const iconSprite = new URL('./icons.svg', import.meta.url).href;
const calibrationDialog = setupCalibrationDialog(byId('calibration-dialog'), fit => {
  state.calibration = fit;
  updateWorkspace();
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const node = document.createElementNS(svgNamespace, 'svg');
  node.classList.add('icon');
  node.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svgNamespace, 'use');
  use.setAttribute('href', iconSprite + '#' + name);
  node.append(use);
  return node;
}

function literatureLink(source, label, externalIcon = false) {
  const link = element('a', 'citation-link', label);
  link.href = source.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (externalIcon) link.append(icon('external'));
  return link;
}

function renderReferences() {
  const references = searchReferences(byId('reference-query').value);
  const list = byId('reference-list');
  byId('reference-count').textContent = references.length + ' 个参考峰';
  list.replaceChildren();
  list.scrollTop = 0;
  if (!references.length) {
    list.append(element('p', 'muted', '未找到参考峰，可尝试物质名称或波数。'));
    return;
  }
  for (const band of references) {
    const card = element('article', 'reference-card');
    const glyph = element('span', 'reference-icon');
    glyph.append(icon(band.icon));
    const copy = element('div');
    const heading = element('div', 'reference-card-heading');
    heading.append(
      element('h3', '', band.title),
      element('span', 'reference-shift', formatShift(band.shift) + ' cm⁻¹'),
    );
    copy.append(
      heading,
      element('p', '', band.description),
      literatureLink(band.source, band.source.label),
    );
    card.append(glyph, copy);
    list.append(card);
  }
}

function setMessage(id, message = '', isError = false) {
  const node = byId(id);
  node.textContent = message;
  node.hidden = !message;
  node.classList.toggle('error-text', isError);
}

function setTool(tool) {
  state.tool = tool;
  byId('select-peak').setAttribute('aria-pressed', String(tool === 'select'));
  byId('mark-peak').setAttribute('aria-pressed', String(tool === 'mark'));
  chartCanvas.dataset.tool = state.result ? tool : 'select';
}

function setPeakMode(mode) {
  draft.peakMode = mode;
  setTool(mode === 'manual' ? 'mark' : 'select');
  syncControls();
}

function resetParameters() {
  Object.assign(draft, defaultSettings);
  for (const [name, input] of Object.entries(numericFields)) {
    input.value = defaultSettings[name];
  }
  setPeakMode(defaultSettings.peakMode);
  renderPeakTable();
}

function syncControls() {
  const busy = runningWorker !== null;
  const ready = state.result !== null;
  runButton.disabled = busy || isReading || !state.raw;
  byId('run-label').textContent = isReading ? '正在读取…' : busy ? '正在分析…' : '开始分析';
  byId('reset-settings').disabled = busy;
  for (const button of optionButtons) {
    button.disabled = busy;
    button.setAttribute('aria-pressed', String(draft[button.dataset.option]));
  }
  for (const button of modeButtons) {
    button.disabled = busy;
    button.setAttribute('aria-pressed', String(draft.peakMode === button.dataset.mode));
  }
  modeSwitch.disabled = busy;
  modeSwitch.checked = draft.peakMode === 'automatic';
  numericFields.window.disabled = busy || !draft.smooth;
  numericFields.order.disabled = busy || !draft.smooth;
  numericFields.threshold.disabled = busy || draft.peakMode === 'manual';
  showRaw.disabled = !ready;
  exportImage.disabled = !state.raw;
  byId('mark-peak').disabled = !ready;
  byId('select-peak').disabled = !ready;
  byId('delete-peak').disabled = state.selected === null;
  byId('open-calibration').disabled = busy || isReading || !state.raw;
  const calibrationStatus = byId('calibration-status');
  calibrationStatus.hidden = !state.calibration;
  calibrationStatus.textContent = state.calibration ? '波数已校正 · ' + state.calibration.points.length + ' 点' : '';
}

function renderStatus() {
  const status = byId('chart-status');
  status.replaceChildren();
  const badge = (label, name, style = '') => {
    const chip = element('span', ('status-badge ' + style).trim());
    chip.append(icon(name), label);
    status.append(chip);
  };
  if (runningWorker) {
    badge('正在分析', 'wave');
    return;
  }
  if (!state.result) {
    badge('原始光谱已载入', 'file');
    return;
  }
  if (state.applied.baseline) {
    if (state.result.baselineConverged) badge('基线已校正', 'check', 'status-good');
    else badge('基线拟合达到迭代上限', 'info', 'status-warning');
  }
  if (state.applied.smooth) badge('SG 去噪已完成', 'check', 'status-good');
  badge('已识别 ' + state.peaks.length + ' 个峰', 'wave');
}

function emptyResultsMessage() {
  if (runningWorker) return '正在计算峰识别结果…';
  if (!state.result) return '点击「开始分析」生成峰识别结果。';
  if (state.applied.peakMode === 'manual') return '在光谱图上点击要标记的峰。';
  return '当前阈值下未发现峰。可调整阈值或手动标记。';
}

function referenceAlternatives(matches) {
  const details = element('details', 'match-alternates');
  const list = element('ul');
  for (const { band } of matches) {
    const option = element('li');
    const label = formatShift(band.shift) + ' cm⁻¹ · ' + band.assignment;
    option.append(literatureLink(band.source, label));
    list.append(option);
  }
  details.append(element('summary', '', '另有 ' + matches.length + ' 个候选'), list);
  return details;
}

function renderPeakTable() {
  peaksBody.replaceChildren();
  if (!state.peaks.length) {
    const row = element('tr');
    const cell = element('td', 'no-data', emptyResultsMessage());
    cell.colSpan = 5;
    row.append(cell);
    peaksBody.append(row);
    return;
  }

  const rows = document.createDocumentFragment();
  for (const peak of state.peaks) {
    const row = element('tr');
    row.dataset.peak = String(peak.index);
    const calibrated = correctedShift(peak.shift, state.calibration);
    const shift = formatShift(calibrated);
    const marker = element('button', 'peak-choice', shift);
    marker.type = 'button';
    marker.setAttribute('aria-label', '选择 ' + shift + ' cm⁻¹ 峰');
    const position = element('td');
    position.append(marker);
    if (state.calibration) position.append(element('small', 'measured-value', '实测 ' + formatShift(peak.shift)));
    const signal = element('td', '', formatIntensity(peak.intensity));
    signal.title = String(peak.intensity);
    const [match, ...alternatives] = draft.match ? matchReferences(calibrated) : [];
    const assignment = element('td', match ? '' : 'muted',
      match ? match.band.assignment : draft.match ? '未匹配' : '匹配已关闭');
    const distance = element('td', match ? '' : 'muted', match ? undefined : '—');
    const citation = element('td', match ? '' : 'muted', match ? undefined : '—');
    if (match) {
      distance.append(element('span', 'distance-tag', formatShift(match.distance) + ' cm⁻¹'));
      citation.append(literatureLink(match.band.source, match.band.source.citation, true));
    }
    if (alternatives.length) assignment.append(referenceAlternatives(alternatives));
    row.append(position, signal, assignment, distance, citation);
    rows.append(row);
  }
  peaksBody.append(rows);
  syncSelection();
}

function syncSelection() {
  for (const row of peaksBody.querySelectorAll('[data-peak]')) {
    const selected = Number(row.dataset.peak) === state.selected;
    row.classList.toggle('selected', selected);
    row.querySelector('button').setAttribute('aria-pressed', String(selected));
  }
  byId('delete-peak').disabled = state.selected === null;
}

function drawSpectrum() {
  chart.update(state.raw, state.result, state.peaks, state.selected, showRaw.checked, state.calibration);
}

function updateWorkspace() {
  syncControls();
  drawSpectrum();
  renderStatus();
  renderPeakTable();
}

function selectPeak(index) {
  state.selected = index;
  const peak = state.peaks.find(candidate => candidate.index === index);
  if (peak) chart.focusPeak(peak.shift);
  syncSelection();
  drawSpectrum();
}

function stopAnalysis() {
  runningWorker?.terminate();
  runningWorker = null;
}

function loadSpectrum(raw, name, details, uploaded = false) {
  stopAnalysis();
  calibrationDialog.reset();
  state.raw = raw;
  state.uploaded = uploaded;
  state.result = null;
  state.applied = null;
  state.peaks = [];
  state.selected = null;
  state.calibration = null;
  const fileName = byId('file-name');
  fileName.textContent = name;
  fileName.title = name;
  byId('file-meta').textContent = details + ' · ' + raw.shifts.length.toLocaleString('zh-CN') + ' 点';
  setMessage('file-error');
  setMessage('analysis-message');
  setMessage('export-message');
  setTool(draft.peakMode === 'manual' ? 'mark' : 'select');
  updateWorkspace();
}

function loadSample() {
  fileRequest += 1;
  isReading = false;
  resetParameters();
  showRaw.checked = true;
  loadSpectrum(sampleSpectrum(), sampleName, '合成示例');
  runAnalysis();
}

async function readFile(file) {
  const request = ++fileRequest;
  isReading = true;
  setMessage('file-error');
  syncControls();
  try {
    if (!/\.(csv|txt)$/i.test(file.name)) throw new Error('请选择 .csv 或 .txt 光谱文件。');
    const bytes = await file.arrayBuffer();
    if (request !== fileRequest) return;
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new Error('请将光谱文件保存为 UTF-8 编码后重新导入。');
    }
    const raw = parseSpectrum(text);
    loadSpectrum(raw, file.name, (file.size / 1024).toFixed(2) + ' KB', true);
  } catch (error) {
    if (request === fileRequest) setMessage('file-error', error.message, true);
  } finally {
    if (request === fileRequest) {
      isReading = false;
      syncControls();
    }
  }
}

function runAnalysis() {
  if (runningWorker || isReading || !state.raw) return;
  const settings = { ...draft };
  for (const [name, input] of Object.entries(numericFields)) settings[name] = input.valueAsNumber;

  try {
    validateSettings(settings, state.raw.shifts.length);
    setMessage('analysis-message');
    const worker = new Worker(new URL('./analysis-worker.js', import.meta.url), { type: 'module' });
    runningWorker = worker;
    worker.addEventListener('message', ({ data }) => {
      if (worker !== runningWorker) return;
      stopAnalysis();
      if (data.error) {
        setMessage('analysis-message', data.error, true);
      } else {
        state.result = data.result;
        state.applied = settings;
        state.peaks = data.result.peaks;
        state.selected = null;
        setTool(settings.peakMode === 'manual' ? 'mark' : 'select');
        const notes = [];
        if (data.result.resampled) notes.push('已将采样点插值到等距波数网格。');
        if (!data.result.baselineConverged) notes.push('基线拟合达到 50 轮上限，已采用最后一次拟合。');
        setMessage('analysis-message', notes.join(' '));
        if (state.uploaded) void recordCompletedAnalysis();
      }
      updateWorkspace();
    }, { once: true });
    worker.addEventListener('error', event => {
      event.preventDefault();
      if (worker !== runningWorker) return;
      stopAnalysis();
      setMessage('analysis-message', '分析模块载入失败，请刷新网页后重试。', true);
      updateWorkspace();
    }, { once: true });
    worker.postMessage({ spectrum: state.raw, settings });
    syncControls();
    renderStatus();
    if (!state.peaks.length) renderPeakTable();
  } catch (error) {
    stopAnalysis();
    setMessage('analysis-message', error.message, true);
    syncControls();
  }
}

dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (file) readFile(file);
});
for (const eventName of ['dragenter', 'dragover']) {
  dropZone.addEventListener(eventName, event => {
    event.preventDefault();
    dropZone.classList.add('dragging');
    event.dataTransfer.dropEffect = 'copy';
  });
}
dropZone.addEventListener('dragleave', event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('dragging');
});
dropZone.addEventListener('drop', event => {
  event.preventDefault();
  dropZone.classList.remove('dragging');
  const files = event.dataTransfer.files;
  if (files.length === 1) readFile(files[0]);
  else if (files.length > 1) setMessage('file-error', '请每次导入一条光谱。', true);
});
byId('load-sample').addEventListener('click', loadSample);

for (const button of optionButtons) {
  button.addEventListener('click', () => {
    const option = button.dataset.option;
    draft[option] = !draft[option];
    syncControls();
    if (option === 'match') renderPeakTable();
  });
}
for (const button of modeButtons) {
  button.addEventListener('click', () => setPeakMode(button.dataset.mode));
}
modeSwitch.addEventListener('change', () => setPeakMode(modeSwitch.checked ? 'automatic' : 'manual'));
byId('reset-settings').addEventListener('click', () => {
  resetParameters();
  setMessage('analysis-message', '已恢复默认参数。点击「开始分析」应用。');
});
form.addEventListener('submit', event => {
  event.preventDefault();
  runAnalysis();
});

peaksBody.addEventListener('click', event => {
  if (event.target.closest('a, details')) return;
  const row = event.target.closest('[data-peak]');
  if (row) selectPeak(Number(row.dataset.peak));
});
chartCanvas.addEventListener('pointerup', event => {
  if (!state.result || event.button !== 0 || !event.isPrimary) return;
  const sample = chart.pointerSample(event);
  if (!sample) return;
  if (state.tool === 'mark') {
    if (!state.peaks.some(peak => peak.index === sample.index)) {
      state.peaks.push(peakAt(state.result.processed, sample.index));
      state.peaks.sort((left, right) => left.index - right.index);
      renderPeakTable();
      renderStatus();
    }
    selectPeak(sample.index);
  } else {
    selectPeak(chart.peakNear(sample)?.index ?? null);
  }
});
byId('select-peak').addEventListener('click', () => setTool('select'));
byId('mark-peak').addEventListener('click', () => setTool('mark'));
byId('delete-peak').addEventListener('click', () => {
  if (state.selected === null) return;
  state.peaks = state.peaks.filter(peak => peak.index !== state.selected);
  state.selected = null;
  updateWorkspace();
});

function zoom(factor) {
  const peak = state.peaks.find(candidate => candidate.index === state.selected);
  chart.zoom(factor, peak?.shift);
}
byId('zoom-in').addEventListener('click', () => zoom(2 / 3));
byId('zoom-out').addEventListener('click', () => zoom(1.5));
byId('reset-view').addEventListener('click', () => chart.reset());
showRaw.addEventListener('change', drawSpectrum);
exportImage.addEventListener('click', async () => {
  setMessage('export-message');
  try {
    const image = await chart.exportPng();
    const url = URL.createObjectURL(image);
    const link = element('a');
    link.href = url;
    link.download = 'raman-spectrum.png';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    setMessage('export-message', '无法导出 PNG 图片，请重试。', true);
  }
});
byId('reference-query').addEventListener('input', renderReferences);
byId('open-calibration').addEventListener('click', () => {
  calibrationDialog.open(state.raw.shifts, state.peaks, state.selected, state.calibration);
});

const guide = byId('guide-dialog');
for (const button of document.querySelectorAll('[data-guide]')) {
  button.addEventListener('click', () => {
    if (!guide.open) guide.showModal();
  });
}
const navigation = document.querySelectorAll('.sidebar a');
function highlightNavigation() {
  const section = location.hash === '#upload' ? '#upload' : '#spectrum';
  for (const link of navigation) {
    if (link.hash === section) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', highlightNavigation);
highlightNavigation();
renderReferences();
loadSample();
initializeUsageStatistics();
