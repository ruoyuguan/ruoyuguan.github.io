// Statelessly indexed source noise + symmetric FIR. A new seek reconstructs
// the filter's complete past and future neighborhood at that sample index.
const FS = 8192,
  R = 1024,
  taps = 24,
  phases = 1024;
export const scale = 0.0215;
const voice = 0.5 / Math.sqrt(3 * (1 + (0.52 * 0.52) / 2));
function noise(index, seed) {
  let x = (seed + Math.imul(index, 0x6d2b79f5)) | 0;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return (((x ^ (x >>> 14)) >>> 0) + 0.5 - 2147483648) * (Math.sqrt(12) / 4294967296);
}
// Symmetric, windowed-sinc interpolation to the device sample rate.
const interp = new Float64Array((phases + 1) * taps);
for (let i = 0; i <= phases; i++) {
  let sum = 0;
  for (let j = 0; j < taps; j++) {
    const x = j + 1 - taps / 2 - i / phases,
      a = Math.PI * x;
    const v =
      (x === 0 ? 1 : Math.sin(a) / a) *
      (0.42 + 0.5 * Math.cos((2 * a) / taps) + 0.08 * Math.cos((4 * a) / taps));
    interp[i * taps + j] = v;
    sum += v;
  }
  for (let j = 0; j < taps; j++) interp[i * taps + j] /= sum;
}
class Layer {
  constructor(h, i, star, first) {
    this.h = new Float64Array(h);
    this.star = star;
    this.seed = 20261224 + 700 + i;
    // Duplicated ring for contiguous access around every FIR center.
    this.ring = new Float64Array(8192);
    this.out = new Float64Array(64);
    for (let k = first - R; k < first + R; k++) this.set(k);
  }
  set(k) {
    const j = k & 4095;
    this.ring[j] = this.ring[j + 4096] = noise(k, this.seed);
  }
  push(k) {
    this.set(k + R);
    const b = this.ring,
      h = this.h,
      c = ((k - R) & 4095) + R;
    let y = b[c] * h[0];
    for (let j = 1; j <= R; j++) y += (b[c - j] + b[c + j]) * h[j];
    const s = this.star;
    const a = s ? voice * (1 + s.depth * Math.cos(2 * Math.PI * s.rate_Hz * (k / FS) + s.phase_rad)) : 1;
    this.out[k & 63] = scale * a * y;
  }
  sample(k, offset) {
    const arr = this.out;
    let y = 0;
    for (let j = 0; j < taps; j++) y += interp[offset + j] * arr[(k + j) & 63];
    return y;
  }
}
export class Stream {
  constructor(kernels, stars, rate, start = 0) {
    this.rate = rate;
    this.start = start;
    this.frame = 0;
    this.next = Math.floor(start * FS) + 1 - taps / 2;
    this.layers = kernels.map((h, i) => new Layer(h, i, stars[i - 1], this.next));
  }
  write(ch, from, to) {
    for (let j = from; j < to; j++) {
      const position = (this.start + this.frame++ / this.rate) * FS;
      const k = Math.floor(position);
      while (this.next <= k + taps / 2) {
        for (let i = 0; i < 4; i++) this.layers[i].push(this.next);
        this.next++;
      }
      const offset = Math.round((position - k) * phases) * taps;
      for (let i = 0; i < 4; i++) ch[i][j] = this.layers[i].sample(k + 1 - taps / 2, offset);
    }
  }
}
