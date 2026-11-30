// Synthetic original demo. Generated locally so the studio opens offline.
export function makeDemo(context) {
  const rate = 24000, duration = 32, beat = 0.5, tau = Math.PI * 2;
  const buffer = context.createBuffer(1, rate * duration, rate);
  const out = buffer.getChannelData(0), root = [55, 43.6535, 65.4064, 48.9994];
  let noise = 17, previous = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, bar = Math.floor(t / 2), phase = t % beat;
    const f = root[Math.floor(bar / 2) % 4];
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
    const n = noise / 2147483648 - 1;
    const intro = Math.min(1, t / 2), fade = Math.min(1, (duration - t) / 2);
    const kick = 0.46 * Math.exp(-phase * 13) * Math.sin(tau * (49 * phase + 1.7 * (1 - Math.exp(-phase * 38))));
    const bass = 0.24 * Math.sin(tau * f * t) * (0.5 + 0.5 * Math.exp(-phase * 6));
    const pad = 0.07 * (Math.sin(tau * f * 2 * t) + Math.sin(tau * f * 2.3784 * t) + Math.sin(tau * f * 3 * t)) * (0.65 + 0.35 * Math.sin(t * 0.5));
    const snare = Math.floor(t / beat) % 2 ? 0.18 * n * Math.exp(-phase * 24) : 0;
    const hat = (n - previous) * 0.055 * Math.exp(-(t % 0.25) * 55);
    const arp = 0.11 * Math.sin(tau * f * [4, 6, 4.7568, 8][Math.floor(t * 4) % 4] * t) * Math.exp(-(t % 0.25) * 8);
    out[i] = intro * fade * (bass + pad + (bar < 2 ? 0.4 : 1) * kick + (bar >= 2 ? snare + hat : 0) + (bar >= 4 ? arp : 0));
    previous = n;
  }
  return buffer;
}

export function analyzeBuffer(buffer, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysis-worker.js', import.meta.url), { type: 'module' });
    const stop = () => { worker.terminate(); signal?.removeEventListener('abort', abort); };
    const abort = () => { stop(); reject(new DOMException('Cancelled', 'AbortError')); };
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(new Error(data.error)); else resolve(data.track);
    };
    worker.onerror = event => { stop(); reject(new Error(event.message || 'Audio analysis failed.')); };
    try {
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice());
      worker.postMessage({ channels, sampleRate: buffer.sampleRate }, channels.map(channel => channel.buffer));
    } catch (error) { stop(); reject(error); }
  });
}

export class Transport {
  constructor(context, onEnd) {
    this.context = context;
    this.onEnd = onEnd;
    this.offset = 0;
    this.source = null;
  }
  get time() {
    if (!this.buffer) return 0;
    return Math.min(this.buffer.duration, this.offset + (this.source ? this.context.currentTime - this.started : 0));
  }
  load(buffer) { this.pause(); this.buffer = buffer; this.offset = 0; }
  play() {
    if (!this.buffer || this.source) return;
    if (this.offset >= this.buffer.duration) this.offset = 0;
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.context.destination);
    this.started = this.context.currentTime;
    this.source = source;
    source.onended = () => {
      source.disconnect();
      if (this.source === source) { this.source = null; this.offset = this.buffer.duration; this.onEnd(); }
    };
    source.start(0, this.offset);
  }
  pause() {
    if (!this.source) return;
    this.offset = this.time;
    const source = this.source; this.source = null;
    source.onended = null; source.stop(); source.disconnect();
  }
  seek(seconds) {
    const playing = !!this.source;
    this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration, seconds));
    if (playing && this.offset < this.buffer.duration) this.play();
  }
}

