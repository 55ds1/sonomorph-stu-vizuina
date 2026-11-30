export const scenes = ['Orbit', 'Bloom', 'Flux', 'Eclipse', 'Chimera'];
const pairings = { 3: [0, 1], 4: [1, 2] };
export const palettes = [
  { name: 'Ultraviolet', colors: ['#7865ff', '#ef76ed', '#ffa05b'], base: '#100c23' },
  { name: 'Solar', colors: ['#fa445b', '#ff963e', '#fff2a2'], base: '#1c0a11' },
  { name: 'Glacier', colors: ['#526fff', '#38e4e9', '#c0ffd9'], base: '#07151e' },
  { name: 'Acid', colors: ['#207885', '#a6fa36', '#f5ffb1'], base: '#0d1913' }
];
export const defaultSettings = Object.freeze({ scene: 0, palette: 0, detail: 0.62, motion: 0.55 });
export const STRANDS = 72, STEPS = 216;
const tau = Math.PI * 2;

// Sample a Lorenz orbit once. Flux draws an open bundle of filaments along
// different phases of this trajectory; there is no jump back to the first point.
const lorenz = (() => {
  const samples = new Float32Array(12288 * 3);
  let x = 0.16, y = 1.3, z = 8;
  const dt = 0.006;
  for (let i = -1000; i < samples.length / 3; i++) {
    const dx = 10 * (y-x), dy = x*(28-z)-y, dz = x*y-(8/3)*z;
    const mx=x+dx*dt/2, my=y+dy*dt/2, mz=z+dz*dt/2;
    x+=dt*10*(my-mx); y+=dt*(mx*(28-mz)-my); z+=dt*(mx*my-(8/3)*mz);
    if (i>=0) { samples[3*i]=x/16; samples[3*i+1]=(z-25)/22; samples[3*i+2]=y/23; }
  }
  return samples;
})();

export function makeGeometry() {
  return new Float32Array(STRANDS * (STEPS + 1) * 4);
}

// Each point carries projected x/y, palette position and light. The same mesh
// drives WebGL, the software renderer, seeking, thumbnails and export.
export function compose(points, f, options) {
  const { scene, detail, motion } = options;
  const hash = (Math.imul(f.seed ^ (scene + 1), 2654435761) >>> 0) / 4294967296;
  const drift = f.travel * (0.18 + motion * 0.78) + hash * tau;
  const turn = hash * 0.7 + drift * 0.17 + f.progress * 1.1;
  const tilt = 0.56 + 0.27 * Math.sin(drift * 0.33) + scene * 0.1;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const az = -0.34 + 0.2 * Math.sin(turn), ca = Math.cos(az), sa = Math.sin(az);
  const ripple = (0.04 + f.mid * 0.09 + f.air * 0.035) * detail;
  const width = 0.74 + detail * 0.63 + f.structure * 0.13;
  const breath = 0.95 + 0.045 * f.bass + 0.015 * f.attack + 0.14 * (f.bassAttack ?? 0);
  const bend = 0.18 * (f.midAttack ?? 0);
  const shimmer = f.airAttack ?? 0;
  const strands = Math.round(30 + detail * (STRANDS - 30));
  const orbitStart = Math.floor(hash*4200) + f.progress*3900 + 90*Math.sin(drift*0.15);
  const pairing = pairings[scene];
  const outerCount = pairing ? Math.floor(strands * 0.56) : strands;
  const innerTurn = 1.35 - 0.29 * Math.sin(drift * 0.7);
  const innerCos = Math.cos(innerTurn), innerSin = Math.sin(innerTurn);
  let i = 0;
  for (let line = 0; line < strands; line++) {
    const inner = line >= outerCount;
    const family = pairing ? pairing[Number(inner)] : scene;
    const u = inner ? (line - outerCount) / (strands - outerCount - 1) : line / (outerCount - 1);
    const band = (u * 2 - 1) * width;
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS * tau;
      const wave = Math.sin(3 * t + drift + band * 1.7);
      let x, y, z;
      if (family === 0) {
        const theta = 2 * t + turn + band * 0.24;
        const twist = 3 * t + band * 1.32 + 0.36 * wave + drift * 0.45;
        const radius = 0.86 + (0.37 + 0.055 * Math.sin(drift)) * Math.cos(twist) + ripple * wave;
        x = radius * Math.cos(theta); y = radius * Math.sin(theta); z = 0.68 * Math.sin(twist);
      } else if (family === 1) {
        const theta = t + turn + band * 0.35;
        const petal = 4 * t + band * 0.76 + drift * 0.37;
        const lace = wave + 0.48*Math.sin(6*t + 1.2*wave + band) + 0.23*Math.sin(12*t + 1.6*wave - drift);
        const radius = 0.86 + 0.30 * Math.cos(petal) + band * 0.16 + ripple * lace;
        x = radius * Math.cos(theta); y = radius * Math.sin(theta);
        z = 0.49 * Math.sin(petal + band) + 0.22 * Math.cos(2 * t + band);
      } else {
        const cursor = 160 + orbitStart + k * 4.2 + u * 16;
        const index = Math.floor(cursor), mix = cursor-index, a = index*3;
        x = lorenz[a] + (lorenz[a+3]-lorenz[a])*mix + band*0.13*Math.cos(t+drift);
        y = lorenz[a+1] + (lorenz[a+4]-lorenz[a+1])*mix + band*0.14*Math.sin(2*t+drift);
        z = lorenz[a+2] + (lorenz[a+5]-lorenz[a+2])*mix + band*0.14 + ripple*wave;
      }
      const crest = 0.5 + 0.5 * Math.sin(17 * t + u * 11 + drift * 3);
      const glint = shimmer * crest ** 4;
      z += bend * Math.sin(3 * t - f.progress * 20 - u * 4) + 0.055 * glint;
      if (inner) {
        const innerScale = scene === 3 ? 0.60 : 0.82;
        const crossX = x * innerCos - z * innerSin;
        z = (x * innerSin + z * innerCos) * innerScale;
        x = crossX * innerScale;
        y *= innerScale;
      }
      const depth = y * st + z * ct, py = y * ct - z * st;
      const zoom = breath * 2.9 / (3.1 - depth * 0.34);
      points[i++] = (x * ca - py * sa) * zoom;
      points[i++] = (x * sa + py * ca) * zoom;
      points[i++] = 0.5 + 0.43 * Math.sin(t + turn * 0.6 + band * 0.66 + (inner ? 1.5 : 0));
      points[i++] = 0.44 + 0.35 * (depth + 1) / 2 + 0.18 * Math.cos(band * 1.6) + 0.43 * glint;
    }
  }
  return strands;
}

