import { analyzeSpectrum } from './analysis.js';

self.addEventListener('message', ({ data: { spectrum, settings } }) => {
  try {
    self.postMessage({ result: analyzeSpectrum(spectrum, settings) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
