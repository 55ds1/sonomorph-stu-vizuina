import { analyzeTrack } from './analysis.js';

self.onmessage = ({ data }) => {
  try {
    const track = analyzeTrack(data.channels, data.sampleRate);
    const buffers = Object.values(track).filter(ArrayBuffer.isView).map(view => view.buffer);
    self.postMessage({ track }, buffers);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};

