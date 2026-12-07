const site = new URL('https://chutianduan.github.io/raman-spectrum-analyzer/');
const namespace = site.hostname;
const project = 'raman-spectrum-analyzer';
const endpoint = 'https://abacus.jasoncameron.dev';
const displayedCounts = new Map();
const failedMetrics = new Set();

function isPublishedSite() {
  return location.origin === site.origin && location.pathname.startsWith(site.pathname);
}

async function requestCount(metric, operation) {
  const url = [endpoint, operation, namespace, project + '.' + metric].join('/');
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: operation === 'hit',
    signal: AbortSignal.timeout(6000),
  });
  const result = await response.json();
  if (operation === 'get' && response.status === 404 && result.error === 'Key not found') return 0;
  if (!response.ok || !Number.isSafeInteger(result.value) || result.value < 0) {
    throw new Error('Invalid counter response');
  }
  return result.value;
}

function countBrowserOnce(metric) {
  const storageKey = project + ':counted-' + metric;
  const increment = async () => {
    let storage;
    try {
      storage = window.localStorage;
      if (storage.getItem(storageKey)) return requestCount(metric, 'get');
    } catch {
      // A browser that disallows storage cannot be reliably counted only once.
      return requestCount(metric, 'get');
    }
    const value = await requestCount(metric, 'hit');
    try {
      storage.setItem(storageKey, '1');
    } catch {
      // The event was received even if the browser could not save its marker.
    }
    return value;
  };

  // Serialize first visits and first uses across tabs on the same origin.
  return navigator.locks ? navigator.locks.request(storageKey, increment) : increment();
}

async function updateMetric(metric, read) {
  let recorded = false;
  try {
    const count = await read();
    const output = document.getElementById('usage-' + metric);
    if (output && count >= (displayedCounts.get(metric) ?? -1)) {
      displayedCounts.set(metric, count);
      output.textContent = count.toLocaleString('zh-CN');
    }
    failedMetrics.delete(metric);
    recorded = true;
  } catch {
    failedMetrics.add(metric);
  }
  const error = document.getElementById('usage-error');
  if (error) error.hidden = failedMetrics.size === 0;
  return recorded;
}

export function recordVisit() {
  if (isPublishedSite()) void updateMetric('visitors', () => countBrowserOnce('visitors'));
}

export function initializeUsageStatistics() {
  if (!isPublishedSite()) return;
  document.getElementById('usage-stats').hidden = false;
  recordVisit();
  void updateMetric('users', () => requestCount('users', 'get'));
  void updateMetric('analyses', () => requestCount('analyses', 'get'));
}

export async function recordCompletedAnalysis() {
  if (!isPublishedSite()) return;
  const recorded = await updateMetric('analyses', () => requestCount('analyses', 'hit'));
  if (recorded) await updateMetric('users', () => countBrowserOnce('users'));
}
