// One spectral slice every 40 ms, averaged across channels in the power domain.
const SIZE = 1024;
const STEP = 0.04;
const features = ['energy', 'bass', 'mid', 'air', 'attack'];
const attackBands = ['bassAttack', 'midAttack', 'airAttack'];
const release = [0.14, 0.09, 0.055];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function spectrumTables() {
  const reverse = new Uint16Array(SIZE);
  const window = new Float32Array(SIZE);
  const cosine = new Float64Array(SIZE / 2);
  const sine = new Float64Array(SIZE / 2);
  for (let i = 0; i < SIZE; i++) {
    let n = i;
    for (let bit = 0; bit < 10; bit++, n >>= 1) reverse[i] = (reverse[i] << 1) | (n & 1);
    window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (SIZE - 1));
    if (i < SIZE / 2) {
      cosine[i] = Math.cos(-2 * Math.PI * i / SIZE);
      sine[i] = Math.sin(-2 * Math.PI * i / SIZE);
    }
  }
  return { reverse, window, cosine, sine };
}

function accumulateSpectrum(samples, start, tables, re, im, power) {
  for (let i = 0; i < SIZE; i++) {
    re[tables.reverse[i]] = (samples[start + i] || 0) * tables.window[i];
    im[tables.reverse[i]] = 0;
  }
  for (let width = 2; width <= SIZE; width *= 2) {
    const half = width / 2;
    for (let base = 0; base < SIZE; base += width) {
      for (let j = 0; j < half; j++) {
        const a = base + j, b = a + half, k = j * SIZE / width;
        const x = tables.cosine[k] * re[b] - tables.sine[k] * im[b];
        const y = tables.sine[k] * re[b] + tables.cosine[k] * im[b];
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
  for (let k = 1; k < power.length; k++) power[k] += re[k] * re[k] + im[k] * im[k];
}

export function analyzeTrack(channels, sampleRate) {
  if (!channels?.length || !channels[0].length || !(sampleRate > 0)) throw new Error('Empty audio.');
  const length = channels[0].length, duration = length / sampleRate;
  const frames = Math.max(1, Math.ceil(duration / STEP));
  const data = Object.fromEntries(features.map(key => [key, new Float32Array(frames)]));
  const bandFlux = attackBands.map(() => new Float32Array(frames));
  const positiveChanges = new Float64Array(attackBands.length);
  const tables = spectrumTables(), re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  const power = new Float64Array(SIZE / 2), previous = new Float64Array(SIZE / 2);
  let seed = 2166136261;
  for (let frame = 0; frame < frames; frame++) {
    const start = Math.floor(frame * STEP * sampleRate);
    power.fill(0);
    const end = Math.min(length, Math.floor((frame + 1) * STEP * sampleRate));
    const windows = Math.max(1, Math.ceil((end-start) / (SIZE/2)));
    for (let w = 0; w < windows; w++) {
      const center = start + Math.floor((w+0.5)*(end-start)/windows);
      const offset = center - SIZE/2;
      for (const ch of channels) accumulateSpectrum(ch, offset, tables, re, im, power);
    }
    let low = 0, mid = 0, high = 0, flux = 0;
    positiveChanges.fill(0);
    for (let k = 1; k < power.length; k++) {
      const hz = k * sampleRate / SIZE;
      const p = power[k] / (channels.length * windows);
      const band = hz < 240 ? 0 : hz < 2400 ? 1 : 2;
      if (band === 0) low += p;
      else if (band === 1) mid += p;
      else high += p;
      const magnitude = Math.sqrt(p);
      const rise = Math.max(0, magnitude - previous[k]);
      flux += rise;
      positiveChanges[band] += rise * rise;
      previous[k] = magnitude;
    }
    const values = [low + mid + high, low, mid, high];
    for (let i = 0; i < 4; i++) {
      const v = Math.log1p(Math.sqrt(values[i]) * 0.12);
      data[features[i]][frame] = v;
      seed = Math.imul(seed ^ Math.round(v * 1000), 16777619);
    }
    data.attack[frame] = Math.log1p(flux * 0.07);
    for (let band = 0; band < attackBands.length; band++) {
      bandFlux[band][frame] = Math.sqrt(positiveChanges[band]) / SIZE;
    }
  }
  for (const key of features) {
    const sorted = data[key].slice().sort();
    // A floor keeps numerical noise and very quiet passages quiet.
    const scale = Math.max(0.45, sorted[Math.floor((frames - 1) * 0.96)]);
    for (let i = 0; i < frames; i++) data[key][i] = Math.min(1.3, data[key][i] / scale);
  }
  const travel = new Float64Array(frames);
  const structure = new Float32Array(frames);
  for (let band = 0; band < attackBands.length; band++) {
    const fluxes = bandFlux[band];
    const sorted = fluxes.slice().sort();
    const reference = Math.max(0.035, sorted[Math.floor((frames - 1) * 0.96)]);
    const envelope = new Float32Array(frames);
    const decay = Math.exp(-STEP / release[band]);
    let baseline = 0, pulse = 0;
    for (let i = 0; i < frames; i++) {
      const flux = fluxes[i];
      const threshold = Math.max(reference * 0.12, baseline * 1.8);
      const hit = clamp((flux - threshold) / reference, 0, 1);
      pulse = Math.max(hit, pulse * decay);
      envelope[i] = pulse;
      baseline += (flux - baseline) * 0.09;
    }
    data[attackBands[band]] = envelope;
  }
  for (let i = 1; i < frames; i++) {
    structure[i] = structure[i - 1] + 0.028 * (data.energy[i] - structure[i - 1]);
    travel[i] = travel[i - 1] + STEP * (0.14 + structure[i] * 0.52 + data.attack[i] * 0.18);
  }
  return { ...data, structure, travel, duration, step: STEP, seed: (seed ^ length) >>> 0 };
}

export function frameAt(track, seconds) {
  const time = clamp(seconds, 0, track.duration);
  const index = Math.min(track.energy.length - 1, time / track.step);
  const a = Math.floor(index), b = Math.min(a + 1, track.energy.length - 1);
  const lerp = array => array[a] + (array[b] - array[a]) * (index - a);
  const frame = { progress: time / track.duration, seed: track.seed, time };
  for (const key of [...features, 'structure', 'travel']) frame[key] = lerp(track[key]);
  for (const key of attackBands) frame[key] = track[key] ? lerp(track[key]) : 0;
  return frame;
}

