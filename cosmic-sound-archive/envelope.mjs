// Shared by the audition player and the local release. AudioParam.value is
// not a prediction of a future gain. Keep explicit knots on the audio clock.
export const lead = 0.01;
export const stopFade = 0.035;
export const stopTail = lead + stopFade;
const lanes = new WeakMap();

export function gate(param, when, span, attack, release = 0) {
  const up = Math.min(attack, span / 2);
  const end = when + span;
  const knots = [
    [when, 0],
    [when + up, 1],
  ];
  param.setValueAtTime(0, when);
  param.linearRampToValueAtTime(1, when + up);
  if (Number.isFinite(end) && release > 0) {
    const down = end - Math.min(release, span / 2);
    param.setValueAtTime(1, down);
    param.linearRampToValueAtTime(0, end);
    knots.push([down, 1], [end, 0]);
  }
  lanes.set(param, { knots, end });
}

export function glide(param, to, now, seconds) {
  const lane = lanes.get(param);
  const at = now + lead,
    finish = at + seconds;
  // Keep existing trajectories intact when a different fader changes or
  // when a scheduled natural ending will reach silence sooner.
  if (lane?.target === to || (to === 0 && lane?.end <= finish)) return;
  let a, b;
  for (const knot of lane?.knots || []) {
    if (knot[0] >= at) {
      b = knot;
      break;
    }
    a = knot;
  }
  const level =
    a && b ? a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0]) : (a?.[1] ?? b?.[1] ?? param.value);
  param.cancelScheduledValues(at);
  // Canceling a ramp also removes its not-yet-rendered part BEFORE at.
  // Reinstate that part, then anchor the fresh ramp explicitly.
  if (a && b) param.linearRampToValueAtTime(level, at);
  param.setValueAtTime(level, at);
  param.linearRampToValueAtTime(to, finish);
  const knots = [
    [at, level],
    [finish, to],
  ];
  // A second target may arrive during the very same render quantum.
  if (a && b) knots.unshift(a);
  lanes.set(param, { knots, target: to });
}
