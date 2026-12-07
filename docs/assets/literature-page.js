import { referenceBands } from './references.js';
import { recordVisit } from './usage-statistics.js';

const template = document.getElementById('literature-source-template');
const sourceList = document.getElementById('literature-sources');
const groups = new Map();

for (const band of referenceBands) {
  if (!groups.has(band.source)) groups.set(band.source, []);
  groups.get(band.source).push(band);
}

document.getElementById('literature-total').textContent =
  groups.size + ' 项来源 · ' + referenceBands.length + ' 个参考峰';

for (const [source, bands] of groups) {
  const card = template.content.cloneNode(true);
  const heading = card.querySelector('[data-title]');
  heading.id = 'literature-title-' + (sourceList.childElementCount + 1);
  heading.textContent = source.title;
  card.querySelector('article').setAttribute('aria-labelledby', heading.id);
  card.querySelector('table').setAttribute('aria-labelledby', heading.id);
  card.querySelector('[data-citation]').textContent = source.citation + ' · ' + bands.length + ' 个参考峰';
  card.querySelector('[data-link]').href = source.url;
  card.querySelector('[data-link-label]').textContent = source.label;

  const sharedNote = bands.every(band => band.description === bands[0].description) ? bands[0].description : '';
  if (sharedNote) {
    const note = card.querySelector('[data-note]');
    note.textContent = sharedNote;
    note.hidden = false;
    card.querySelector('[data-notes-column]').remove();
  }

  const table = card.querySelector('tbody');
  for (const band of bands.sort((left, right) => left.shift - right.shift)) {
    const row = table.insertRow();
    const peak = document.createElement('th');
    peak.scope = 'row';
    peak.textContent = String(band.shift);
    row.append(peak);
    row.insertCell().textContent = band.assignment;
    if (!sharedNote) row.insertCell().textContent = band.description;
  }
  sourceList.append(card);
}

recordVisit();
