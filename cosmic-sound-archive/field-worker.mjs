// Length unit in the galaxy scene is one kpc. Galactic Cartesian axes translated
// to the adopted center, in the IAU plane. East longitude positive, +Z north.
const center = [0, 0, 0],
  sun = [-8.15, 0, 0];
const parsecLy = 3.261563777167434;
const GM = 1.3271244e11; // IAU nominal solar mass parameter, km³ s⁻²
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const mul = (a, k) => a.map((x) => x * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rad = Math.PI / 180;
const distances = {
  'ZTF J1539': {
    name: 'J1539+5027',
    parallax: [2469, 1253],
    stellar: [2340, 140],
    prior: 795,
    reference: 'Burdge et al. (2020)',
  },
  'SDSS J0651': {
    name: 'J0651+2844',
    parallax: [958, 370],
    stellar: [1000, 100],
    prior: 400,
    reference: 'Brown et al. (2011)',
  },
  'ZTF J2029': {
    name: 'J2029+1534',
    parallax: [1095, 644],
    stellar: [2020, 150],
    prior: 400,
    reference: 'Burdge et al. (2020)',
  },
};
function along(l, b, d) {
  const u = l * rad,
    v = b * rad;
  return add(sun, mul([Math.cos(u) * Math.cos(v), Math.sin(u) * Math.cos(v), Math.sin(v)], d / 1000));
}
function separation(s) {
  return Math.cbrt(GM * (s.masses_solar[0] + s.masses_solar[1]) * (s.period_s / (2 * Math.PI)) ** 2);
}
function locate(s, directions, method = 'parallax') {
  const m = distances[s.source],
    { l_deg: l, b_deg: b } = directions[s.source];
  const [d, sigma] = m[method],
    point = (x) => along(l, b, x);
  return {
    ...m,
    source: s.source,
    method,
    l,
    b,
    d,
    sigma,
    xyz: point(d),
    low: point(d - sigma),
    high: point(d + sigma),
    aKm: separation(s),
  };
}
function random(seed) {
  return () => {
    let z = (seed = (seed + 0x6d2b79f5) >>> 0);
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return (((z ^ (z >>> 14)) >>> 0) + 0.5) / 4294967296;
  };
}
// Adapt spatial shapes only (Korol et al., 2019, eqs 1, 2). Three quarters
// disk by design. Draws are not templates and have no individual audio or flux.
const model = {
  seed: 193071,
  n: 49152,
  diskFraction: 0.75,
  length: 2.5,
  height: 0.3,
  trunc: 19,
  bulge: 0.5,
};
function population(n = model.n) {
  const x = new Float32Array(n * 4),
    u = random(model.seed);
  const normal = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    if (u() < model.diskFraction) {
      // sum of two exponentials -> R exp(-R/Rd). Reject, never clamp.
      let r;
      do r = -model.length * Math.log(u() * u());
      while (r > model.trunc);
      const a = u() * 2 * Math.PI;
      x[k] = r * Math.cos(a);
      x[k + 1] = r * Math.sin(a);
      x[k + 2] = model.height * Math.atanh(2 * u() - 1);
      x[k + 3] = 0;
    } else {
      for (let j = 0; j < 3; j++) x[k + j] = model.bulge * normal();
      x[k + 3] = 1;
    }
  }
  return x;
}

const N = 1472,
  atlasLength = 2 * N * N;
async function loadField(signal) {
  const res = await fetch(new URL('./field.bin', import.meta.url), { signal });
  if (!res.ok) throw Error('Dust field unavailable');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length !== atlasLength + 64 ** 3) throw Error('Incomplete optical data');
  const sha = await crypto.subtle.digest('SHA-256', bytes);
  if (
    Array.from(new Uint8Array(sha), (x) => x.toString(16).padStart(2, '0')).join('') !==
    'b16fb58a6d1db0cfbf760a622c3c96d1cb073d7f2a4f896c0182aa2ac162b5de'
  )
    throw Error('Invalid optical data');
  return bytes;
}
function points(field) {
  const u = random(141567),
    tau = 2 * Math.PI;
  const normal = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(tau * u());
  const far = new Float32Array(6 * 160000);
  for (let i = 0; i < far.length; i += 6) {
    const a = tau * u(),
      z = 2 * u() - 1,
      r = Math.sqrt(1 - z * z);
    far[i] = r * Math.cos(a);
    far[i + 1] = r * Math.sin(a);
    far[i + 2] = z;
    far[i + 4] = u() ** 1.83;
    far[i + 5] = u();
  }
  const disk = new Float32Array(6 * 155000);
  // Sampling by a CDF avoids work proportional to the inverse filling factor.
  const n = N * N,
    cumulative = new Float64Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) cumulative[i] = total += field[2 * i] ** 2;

  for (let i = 0; i < disk.length; i += 6) {
    let x,
      y,
      z,
      k = u();
    if (k < 0.1) {
      x = 0.9 * normal();
      y = 0.9 * normal();
      z = 0.51 * normal();
    } else if (k < 0.23) {
      const a = u() * tau,
        r = Math.sqrt(u()) * 15;
      x = r * Math.cos(a);
      y = r * Math.sin(a);
      z = 0.54 * normal();
    } else {
      let l = 0,
        r = n - 1;
      const t = u() * total;
      while (l < r) {
        const m = (r + l) >>> 1;
        if (cumulative[m] < t) l = m + 1;
        else r = m;
      }
      x = (((l % N) + u()) / N - 0.5) * 38;
      y = ((Math.floor(l / N) + u()) / N - 0.5) * 38;
      z = 0.185 * Math.atanh(u() * 2 - 1);
    }
    disk[i] = x;
    disk[i + 1] = y;
    disk[i + 2] = z;
    disk[i + 4] = u() ** 4.6;
    disk[i + 5] = u() * 0.96 + 0.04;
  }
  const sample = population(),
    white = new Float32Array(model.n * 6);
  for (let i = 0; i < model.n; i++) {
    const k = i * 6;
    white[k] = sample[i * 4];
    white[k + 1] = sample[i * 4 + 1];
    white[k + 2] = sample[i * 4 + 2];
    white[k + 3] = sample[i * 4 + 3];
    white[k + 4] = 0.5;
  }
  return { far, disk, white };
}
// This isolated worker prepares the artistic field. It has no audio state.
try {
  const field = await loadField();
  const clouds = points(field);
  self.postMessage({ field, clouds }, [field.buffer, ...Object.values(clouds).map((a) => a.buffer)]);
} catch (err) {
  self.postMessage({ error: String(err.message) });
}
