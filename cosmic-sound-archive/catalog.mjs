export const layers = ['sky', 'J1539', 'J0651', 'J2029'];
export const names = ['Galactic foreground', 'ZTF J1539', 'SDSS J0651', 'ZTF J2029'];
export const catalog = {
  F1: [
    '25-minute focus',
    'A continuous version of the four-layer mix. It fades to silence at 25 minutes.',
  ],
  F2: ['Continuous', 'The same four-layer design with no timer. It continues until you stop it.'],
  A1: ['One binary', 'A single teaching tone at 168.3072 Hz. Its orbit is a hypothetical example.'],
  A2: [
    'Two close tones',
    'The two model tones drift in and out of phase. Listen for a dip near six seconds.',
  ],
  H1: [
    'Galaxy & binaries',
    'A broad wash of simulated signals with three gently pulsing layers. Each layer has its own fader.',
  ],
  M1: [
    'Linear foreground',
    'All frequencies rise by the same factor. The power stays concentrated at the low end.',
  ],
  M2: ['Expanded foreground', 'A power law stretches the same simulated spectrum over a wider range.'],
  M3: [
    'Wide foreground',
    'The most densely packed part of the spectrum spreads out. This is the basis of the H1 foreground.',
  ],
  V0: [
    'Three binaries',
    'Each of the three pairs has its own sound. We use its total mass to place five frequency bands.',
  ],
  V1: [
    'Three pulses',
    'The same three sounds as in V0 swell twice per sped-up orbit. H1 adds them to the foreground.',
  ],
};
export const long = (id) => id === 'F1' || id === 'F2';
export const layered = (id) => id === 'H1' || long(id);
export const duration = (m) => (m.id === 'F1' ? 1500 : m.id === 'F2' ? Infinity : 16);
export const channels = (id) => (layered(id) ? layers : [id]);
export const initial = () => ({
  id: 'H1',
  volume: 15,
  quiet: false,
  faders: [100, 100, 100, 100],
  muted: 0,
  solo: 0,
});
export function effective(m, i) {
  return m.muted & (1 << i) || (m.solo && !(m.solo & (1 << i))) ? 0 : m.faders[i] / 100;
}
export function personal(m) {
  return layered(m.id) && Boolean(m.muted || m.solo || m.faders.some((v) => v !== 100));
}
// Only canonical ASCII integers and IDs. Position is in milliseconds; this
// schema fixes all seeds. No user text or ambient page parameters survive.
export const maxMixMilliseconds = 9999999999999;
export function encode(m, seconds) {
  return (
    (long(m.id) ? '#csa2/' : '#csa1/') +
    [
      m.id,
      Math.min(duration(m) * 1000, Math.round(seconds * 1000)),
      m.volume,
      +m.quiet,
      ...m.faders,
      m.muted,
      m.solo,
    ].join('/')
  );
}
export function decode(s) {
  if (typeof s !== 'string' || s.length > 80) throw Error('Invalid mix link');
  const [schema, id, ...values] = s.split('/');
  if (
    schema !== (long(id) ? '#csa2' : '#csa1') ||
    !Object.hasOwn(catalog, id) ||
    values.length !== 9 ||
    values.some((x) => !/^(0|[1-9]\d{0,12})$/.test(x))
  )
    throw Error('Unknown mix format');
  const [ms, volume, q, a, b, c, d, muted, solo] = values.map(Number),
    faders = [a, b, c, d];
  const mix = { id, volume, quiet: !!q, faders, muted, solo };
  if (
    ms > Math.min(maxMixMilliseconds, duration(mix) * 1000) ||
    volume > 100 ||
    q > 1 ||
    faders.some((x) => x > 100) ||
    muted > 15 ||
    solo > 15
  )
    throw Error('Invalid settings');
  if (encode(mix, ms / 1000) !== s) throw Error('Noncanonical mix link');
  return { mix, seconds: ms / 1000 };
}
export function time(t) {
  const fields = [Math.floor(t / 60) % 60, Math.floor(t % 60)];
  if (t >= 3600) fields.unshift(Math.floor(t / 3600));
  return fields.map((n) => String(n).padStart(2, '0')).join(':');
}
