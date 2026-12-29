import {stars} from './data.mjs';
import {directions} from './inputs.mjs';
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

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
function pose(id, w, h, focus = center) {
  const portrait = w / h < 1;
  const fit = Math.max(w, h) / Math.min(w, h);
  switch (id) {
    case 'face':
      return { target: center, yaw: Math.PI / 2, alt: Math.PI / 2, roll: 0, d: 36 * fit };
    case 'side':
      return { target: center, yaw: 1.755, alt: 0, roll: 0, d: 38 * (portrait ? fit : 1) };
    case 'sun':
      return { target: sun, yaw: 1, alt: 0.68, roll: -0.25, d: Math.max(6, 4.9 * fit) };
    case 'source':
      return { target: focus, yaw: 1.17, alt: 0.33, roll: 0.2, d: 4.75 * fit };
    case 'near':
      return { target: center, yaw: 1.17, alt: 0.064, roll: 0.46, d: 19.3 };
    case 'above':
      return { target: center, yaw: 2.5, alt: 0.84, roll: 0.2, d: 32 * Math.max(1, fit * 0.68) };
    default:
      return {
        target: center,
        yaw: 1.54,
        alt: portrait ? 0.163 : 0.154,
        roll: portrait ? 0.857 : 0.446,
        d: portrait ? 19 * fit : 27.2,
      };
  }
}
function view(c, w, h) {
  const { yaw: y, alt: a, roll: r, target, d } = c;
  const dir = [Math.cos(a) * Math.cos(y), Math.cos(a) * Math.sin(y), Math.sin(a)];
  const rx = [-Math.sin(y), Math.cos(y), 0],
    uy = [-Math.cos(y) * Math.sin(a), -Math.sin(y) * Math.sin(a), Math.cos(a)];
  const right = add(mul(rx, Math.cos(r)), mul(uy, -Math.sin(r)));
  const up = add(mul(uy, Math.cos(r)), mul(rx, Math.sin(r)));
  const eye = add(target, mul(dir, d)),
    focal = Math.max(w, h) * 0.96;
  const project = (p) => {
    const delta = sub(p, eye),
      z = -dot(dir, delta);
    return [w / 2 + (dot(delta, right) * focal) / z, h / 2 - (dot(delta, up) * focal) / z, z];
  };
  return { right, up, dir, eye, focal, w, h, project, scale: focal / d };
}
function mixPose(a, b, t) {
  const k = t * t * (3 - 2 * t);
  const arc = (v) => Math.atan2(Math.sin(v), Math.cos(v));
  return {
    target: add(mul(a.target, 1 - k), mul(b.target, k)),
    yaw: a.yaw + arc(b.yaw - a.yaw) * k,
    alt: a.alt + (b.alt - a.alt) * k,
    roll: a.roll + arc(b.roll - a.roll) * k,
    d: a.d * (b.d / a.d) ** k,
  };
}
function cameraDrag(c, dx, dy, w, h, pan) {
  if (!pan)
    return { ...c, yaw: c.yaw - dx * 0.006, alt: clamp(c.alt + dy * 0.005, -Math.PI / 2, Math.PI / 2) };
  const { right, up, scale } = view(c, w, h);
  const p = add(add(c.target, mul(right, -dx / scale)), mul(up, dy / scale));
  return { ...c, target: p.map((v, i) => clamp(v, i === 2 ? -3 : -17, i === 2 ? 3 : 17)) };
}
function zoom(c, factor) {
  return { ...c, d: clamp(c.d * factor, 1.8, 144) };
}

// Face-on orthographic projection. No optical decoration, 3D texture or GL.
function chartView(c, w, h) {
  const scale = (Math.max(w, h) * 0.96) / c.d;
  const project = (p) => [w / 2 + (p[0] - c.target[0]) * scale, h / 2 - (p[1] - c.target[1]) * scale, 1];
  return { w, h, scale, project };
}
function chartPose(target, d) {
  return { target: [target[0], target[1], 0], yaw: -Math.PI / 2, alt: Math.PI / 2, roll: 0, d };
}
function prepareChart(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('2D graphics unavailable');
  const sample = population();
  let tile,
    previous = null,
    visible = 0,
    unavailable = false;
  // Full extents are cheap to measure once. The Gaussian tail has no formal cut.
  let radius = 0;
  for (let i = 0; i < sample.length; i += 4)
    radius = Math.max(radius, Math.abs(sample[i]), Math.abs(sample[i + 1]));
  function discard() {
    if (tile) {
      tile.image.width = 0;
      tile.image.height = 0;
    }
    tile = null;
  }
  function dots(ink, ox, oy, width, height, scale) {
    let count = 0;
    const size = clamp(0.9 + scale * 0.009, 1.12, 3),
      half = size / 2;
    ink.fillStyle = '#d6e9ff';
    ink.globalAlpha = clamp(0.4 + scale * 0.002, 0.42, 0.83);
    // Use the same deterministic draw order even on the low-power path.
    for (let i = 0; i < sample.length; i += 4) {
      const dx = ox + sample[i] * scale,
        dy = oy - sample[i + 1] * scale;
      if (dx < 0 || dx > width || dy < 0 || dy > height) continue;
      count++;
      ink.fillRect(dx - half, dy - half, size, size);
    }
    ink.globalAlpha = 1;
    return count;
  }

  // While panning a dense chart, keep just the stars in a bounded transparent
  // surface. This is a translation at fixed scale, never an affine zoom.
  // Exact projection and order are retained. Static views draw directly.
  function translate(x, y, w, h, scale, ratio) {
    if (tile && (tile.scale !== scale || tile.w !== w || tile.h !== h || tile.ratio !== ratio))
      discard();
    if (tile && !tile.all && (Math.abs(x - tile.x) > tile.px - 3 || Math.abs(y - tile.y) > tile.py - 3))
      discard();
    if (!tile) {
      const marginX = Math.min(120, Math.ceil(w * 0.25)),
        marginY = Math.min(92, Math.ceil(h * 0.24));
      const extent = Math.ceil(radius * scale + 3),
        cap = 2150000;
      // At overview scale the entire point field often fits. Otherwise
      // retain a margin around the current view, rebuilding before its
      // edge could reach the screen. Keep the grid and labels live.
      const all = 4 * extent * extent * ratio * ratio <= cap;
      const px = all ? extent : marginX;
      const py = all ? extent : marginY;
      const width = all ? 2 * extent : w + 2 * px;
      const height = all ? 2 * extent : h + 2 * py;
      const density = Math.min(ratio, Math.sqrt(cap / (width * height)));
      const image = document.createElement('canvas');
      image.width = Math.max(1, Math.floor(width * density));
      image.height = Math.max(1, Math.floor(height * density));
      const ink = image.getContext('2d');
      if (!ink) {
        image.width = image.height = 0;
        throw Error('No temporary 2D surface');
      }
      ink.setTransform(image.width / width, 0, 0, image.height / height, 0, 0);
      const ox = all ? px : x + px,
        oy = all ? py : y + py;
      dots(ink, ox, oy, width, height, scale);
      tile = { image, ink, x, y, w, h, scale, ratio, width, height, ox, oy, all, px, py };
    }
    if (tile.ink.isContextLost?.()) throw Error('Lost temporary 2D surface');
    ctx.drawImage(tile.image, x - tile.ox, y - tile.oy, tile.width, tile.height);
  }
  function drawChart(v, drag = false) {
    const { w, h, scale, project } = v;
    const ratio = Math.min(devicePixelRatio, 1.65, Math.sqrt(2150000 / (w * h)));
    const rw = Math.max(1, Math.round(w * ratio)),
      rh = Math.max(1, Math.round(h * ratio));
    if (canvas.width !== rw || canvas.height !== rh) {
      canvas.width = rw;
      canvas.height = rh;
    }
    ctx.setTransform(rw / w, 0, 0, rh / h, 0, 0);
    const [x, y] = project(center);
    ctx.fillStyle = '#060a11';
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.strokeStyle = '#9eb6cd2d';
    for (let k = -20; k <= 20; k += 5) {
      ctx.moveTo(x + scale * k, 0);
      ctx.lineTo(x + scale * k, h);
      ctx.moveTo(0, y + scale * k);
      ctx.lineTo(w, y + scale * k);
    }
    ctx.stroke();
    for (let r = 5; r <= 20; r += 5) {
      ctx.beginPath();
      ctx.strokeStyle = '#98c3f156';
      ctx.arc(x, y, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    // In a sparse field a direct draw is inexpensive. Do not allocate a
    // second surface during a continuous zoom or for ordinary static use.
    if (!unavailable && drag && previous === scale && visible > 7000) {
      try {
        translate(x, y, w, h, scale, ratio);
        return;
      } catch {
        unavailable = true; // Draw directly if temporary allocation fails.
      }
    }
    discard();
    previous = scale;
    visible = dots(ctx, x, y, w, h, scale);
  }
  drawChart.discard = discard;
  return drawChart;
}

// Last resort for a tab where even Canvas2D could not allocate a surface.
// Use the same projection and SVG as the real markers. Omit all model dots.
function prepareGrid(ink) {
  const ns = ink.namespaceURI;
  const group = document.createElementNS(ns, 'g');
  group.id = 'referenceRings';
  const circles = [5, 10, 15].map((k) => {
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('stroke', '#9eb6cd66');
    group.append(circle);
    return { circle, k };
  });
  ink.prepend(group);
  function draw(v) {
    group.removeAttribute('display');
    const [x, y] = v.project(center);
    for (const { circle, k } of circles) {
      circle.setAttribute('cx', x);
      circle.setAttribute('cy', y);
      circle.setAttribute('r', k * v.scale);
    }
  }
  draw.simple = true;
  draw.clear = () => group.setAttribute('display', 'none');
  return draw;
}

// Fit both estimates and the distance bars into the free part of the map.
// A displacement on the camera plane projects by f / z, not by f / d.
// Search only at a named destination or resize, never in the animation loop.
const pinRadius = (w, h) => (h < 380 ? 13 : h < 505 || w < 372 ? 15 : 22);
function fitPositions(base, w, h, flat, id, sources, zones) {
  const group = id === 'sun',
    points = [];
  const hit = pinRadius(w, h);
  if (group) points.push({ p: sun, label: 'sun', pad: hit + 2 });
  for (const i of group ? [0, 1, 2] : [id]) {
    for (const set of Object.values(sources)) {
      const s = set[i];
      points.push({ p: s.xyz, label: i, pad: hit + 2 });
      if (!group) for (const p of [s.low, s.high]) points.push({ p, label: i, pad: 9 });
    }
  }
  const step = Math.max(5, Math.min(w, h) / 56);
  const limit = Math.min(w, h) * 0.3;
  let best = base,
    cost = Infinity;
  for (const f of [1, 1.08, 0.92, 1.17, 0.84, 1.28, 0.76, 1.42, 0.68, 1.58]) {
    const distance = Math.abs(Math.log(f)) * Math.min(w, h) * 0.34;
    if (distance >= cost) continue;
    const c = { ...base, d: base.d * f };
    const v = flat ? chartView(c, w, h) : view(c, w, h);
    const projected = points.map(({ p, label, pad }) => {
      const [x, y, z] = v.project(p);
      return { x, y, pad, label, k: flat ? 1 : c.d / z };
    });
    for (let row = 0; row <= Math.ceil(limit / step) * 2; row++) {
      const dy = (row % 2 ? -1 : 1) * Math.ceil(row / 2) * step;
      if (Math.hypot(dy, distance) >= cost) break;
      for (let col = 0; col <= Math.ceil(limit / step) * 2; col++) {
        const dx = (col % 2 ? -1 : 1) * Math.ceil(col / 2) * step;
        const penalty = Math.hypot(dx, dy, distance);
        if (penalty >= cost) break;
        let clear = true;
        for (let i = 0; i < projected.length && clear; i++) {
          const a = projected[i],
            x = a.x + dx * a.k,
            y = a.y + dy * a.k,
            r = a.pad;
          const edge = Math.max(r, 18);
          if (x < edge || x > w - edge || y < edge || y > h - edge) {
            clear = false;
            break;
          }
          for (const zone of zones) {
            if (x + r > zone[0] && x - r < zone[2] && y + r > zone[1] && y - r < zone[3]) {
              clear = false;
              break;
            }
          }
          for (let j = 0; j < i && clear; j++) {
            const b = projected[j];
            if (
              a.label !== b.label &&
              Math.abs(x - b.x - dx * b.k) < 2 * hit + 2 &&
              Math.abs(y - b.y - dy * b.k) < 2 * hit + 2
            )
              clear = false;
          }
        }
        if (!clear) continue;
        if (!penalty) return base;
        const right = flat ? [1, 0, 0] : v.right,
          up = flat ? [0, 1, 0] : v.up;
        const offset = add(mul(right, -dx / v.scale), mul(up, dy / v.scale));
        best = { ...c, target: add(base.target, offset) };
        cost = penalty;
      }
    }
  }
  return best;
}

// The inset always looks down from Galactic north. All its marks have
// real model-space coordinates. Only the main view uses perspective.
function positionDiagram(box, camera, w, h, isChart, selected) {
  const xy = (v) => v.slice(0, 2);
  const focus = camera.target,
    eye = isChart ? null : view(camera, w, h).eye;
  const pin = selected?.xyz;
  const span = Math.max(...[focus, eye].filter(Boolean).flatMap(xy).map(Math.abs));
  const limit = Math.max(20, Math.ceil((span + 1) / 5) * 5);
  const k = 109 / limit;
  const x = (p) => 156 + p[0] * k,
    y = (p) => 133 - p[1] * k;
  const ns = 'http://www.w3.org/2000/svg';
  function draw(tag, parent, attr) {
    const n = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attr)) n.setAttribute(key, value);
    parent.append(n);
    return n;
  }
  const svg = draw('svg', box, { id: 'locatorPlot', viewBox: '0 0 312 266', 'aria-hidden': true });
  const text = (u, v, t) => (draw('text', svg, { x: u, y: v }).textContent = t);
  const line = (from, to, cls) =>
    draw('line', svg, { x1: x(from), y1: y(from), x2: x(to), y2: y(to), class: cls });
  const dot = (p, r, cls) => draw('circle', svg, { cx: x(p), cy: y(p), r, class: cls });
  const at = (p) => 'translate(' + x(p) + ' ' + y(p) + ')';
  line([-limit, 0], [limit, 0], 'axis');
  line([0, -limit], [0, limit], 'axis');
  for (const r of [5, 10, 15]) dot(center, k * r, 'ring');
  text(283, 137, '+x');
  text(156, 16, '+y');
  text(29, 137, '−x');
  text(156, 258, '−y');
  if (pin) line(sun, pin, 'ray');
  if (eye) line(eye, focus, 'look');
  dot(center, 2.2, 'core');
  dot(sun, 3.5, 'sol');
  if (pin) draw('path', svg, { d: 'M0 -5 L5 0 L0 5 L-5 0 Z', transform: at(pin), class: 'star' });
  if (eye) dot(eye, 6.5, 'eye');
  draw('path', svg, { d: 'M-10 0h6 M4 0h6 M0 -10v6 M0 4v6', class: 'focus', transform: at(focus) });
  const table = document.createElement('table');
  table.id = 'locatorReadings';
  const heading = document.createElement('caption');
  heading.textContent = 'Position in kiloparsecs';
  table.append(heading);
  function row(name, values, style, first = false) {
    const tr = table.insertRow();
    tr.className = style;
    const cell = (text, tag, scope) => {
      const n = document.createElement(tag);
      n.textContent = text;
      if (scope) n.scope = scope;
      tr.append(n);
    };
    cell(name, 'th', first ? 'col' : 'row');
    for (const v of values)
      cell(
        first ? v : (Math.abs(v) < 0.005 ? 0 : v).toFixed(2),
        first ? 'th' : 'td',
        first ? 'col' : null,
      );
  }
  row('Place', ['x', 'y', 'z'], '', true);
  row('Center', center, 'core');
  row('Sun', sun, 'sol');
  if (pin) row(selected.source.split(' ')[1], pin, 'star');
  row('Focus', focus, 'focus');
  if (eye) row('Camera', eye, 'eye');
  box.append(table);
}

// All input goes through offsets on one camera. No audio or physical time.
function controls(surface, commands) {
  const fingers = new Map();
  let slide = false,
    blocked = false,
    startingOnPin = null;
  surface.addEventListener(
    'click',
    (e) => {
      if (blocked && e.detail > 0 && e.target.closest('.gPin')) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  function pair() {
    const [p, q] = fingers.values();
    return q
      ? [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.hypot(p[0] - q[0], p[1] - q[1])]
      : [p[0], p[1], 0];
  }
  surface.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (!fingers.size) {
      slide = e.shiftKey || e.button === 1;
      startingOnPin = e.target.closest('.gPin');
      blocked = false;
      commands.stop();
      if (!startingOnPin) surface.focus({ preventScroll: true });
    }
    if (fingers.size > 1) return;
    if (fingers.size === 1) {
      blocked = true;
      startingOnPin = null;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    (startingOnPin || surface).setPointerCapture(e.pointerId);
    surface.classList.add('grabbing');
  });
  surface.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const [x, y, l] = pair();
    if (startingOnPin) {
      if (Math.hypot(e.clientX - x, e.clientY - y) < 4) return;
      blocked = true;
      startingOnPin = null;
      surface.setPointerCapture(e.pointerId);
      surface.focus({ preventScroll: true });
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const [nx, ny, nl] = pair();
    if (nx !== x || ny !== y || l !== nl) {
      commands.drag(nx - x, ny - y, slide || e.shiftKey || !!l, l > 6 && nl > 6 ? l / nl : 1);
    }
  });
  const end = (e) => {
    if (
      e.type === 'lostpointercapture' &&
      e.target !== surface &&
      surface.hasPointerCapture(e.pointerId)
    )
      return;
    if (!fingers.delete(e.pointerId)) return;
    if (!fingers.size) {
      surface.classList.remove('grabbing');
      commands.finish();
    }
  };
  for (const ev of ['lostpointercapture', 'pointerup', 'pointercancel'])
    surface.addEventListener(ev, end);
  surface.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const amount = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? surface.clientHeight : 1);
      commands.zoom(Math.exp(clamp(amount * (e.ctrlKey ? 0.009 : 0.0017), -0.55, 0.55)));
    },
    { passive: false },
  );
  surface.addEventListener('keydown', (e) => {
    if (e.target !== surface || e.altKey || e.ctrlKey || e.metaKey) return;
    const delta = { ArrowLeft: [-28, 0], ArrowRight: [28, 0], ArrowUp: [0, -26], ArrowDown: [0, 26] }[
      e.key
    ];
    if (delta) commands.drag(...delta, e.shiftKey, 1);
    else if (e.key === '+' || e.key === '=') commands.zoom(0.79);
    else if (e.key === '-' || e.key === '_') commands.zoom(1 / 0.79);
    else if (e.key === 'Home') commands.reset();
    else if (e.key === 'Enter') commands.places();
    else return;
    e.preventDefault();
  });
  return () => {
    fingers.clear();
    surface.classList.remove('grabbing');
  };
}

// All landmarks, endpoints and leader lines use the *same* projection as the
// corresponding layer. Only label offsets live in screen space.
function markers(container, ink, onSelect) {
  const buttons = new Map();
  const svg = 'http://www.w3.org/2000/svg';
  function path(name) {
    const p = document.createElementNS(svg, 'path');
    p.setAttribute('class', name);
    ink.append(p);
    return p;
  }
  const ray = path('fromSun'),
    intervalBack = path('intervalBack'),
    interval = path('interval');
  const pen = path('leaders');
  for (const [id, name] of [
    ['sun', 'Sun'],
    ['center', 'Galactic center'],
    ...stars.map((s, i) => [i, s.source.split(' ')[1]]),
  ]) {
    const button = document.createElement('button');
    button.className = 'gPin';
    button.setAttribute('aria-label', typeof id === 'number' ? stars[id].source : name);
    button.dataset.point = id;
    const tag = document.createElement('span');
    tag.textContent = name;
    button.append(tag);
    button.onclick = (event) => onSelect(id, event.detail === 0);
    container.append(button);
    buttons.set(id, { button, tag, len: name.length > 7 ? 111 : name.length > 4 ? 58 : 44 });
  }
  const overlap = (a, b, gap = 0) =>
    a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
  const dp = (v) => Math.round(v * 10) / 10;
  const coord = (x, y) => dp(x) + ' ' + dp(y);
  function segments(v, selected) {
    let main = '',
      ext = '';
    if (selected) {
      const [x, y, z] = v.project(sun),
        [tx, ty, tz] = v.project(selected.xyz);
      const [ax, ay, az] = v.project(selected.low),
        [bx, by, bz] = v.project(selected.high);
      if (z > 0.08 && tz > 0.08) main = 'M' + coord(x, y) + 'L' + coord(tx, ty);
      if (az > 0.08 && bz > 0.08) {
        const d = Math.hypot(by - ay, bx - ax);
        const u = (7 * (by - ay)) / Math.max(0.01, d),
          q = (7 * (ax - bx)) / Math.max(0.01, d);
        if (d > 0.5)
          ext =
            'M' +
            coord(ax, ay) +
            'L' +
            coord(bx, by) +
            'M' +
            coord(ax - u, ay - q) +
            'L' +
            coord(ax + u, ay + q) +
            'M' +
            coord(bx - u, by - q) +
            'L' +
            coord(bx + u, by + q);
      }
    }
    ray.setAttribute('d', main);
    interval.setAttribute('d', ext);
    intervalBack.setAttribute('d', ext);
  }
  return (v, list, place, close, zones) => {
    const { w, h } = v;
    const compact = h < 505 || w < 372;
    const hit = pinRadius(w, h);
    container.style.setProperty('--pin-hit', hit * 2 + 'px');
    container.classList.toggle('closePins', compact);
    const selected = typeof place === 'number';
    segments(v, selected ? list[place] : null);
    const used = zones.slice(),
      candidates = [];
    const ids = Array.from(buttons.keys()).sort((a, b) => (a === place ? -1 : b === place ? 1 : 0));
    for (const id of ids) {
      const entry = buttons.get(id),
        { button } = entry;
      const isSource = typeof id === 'number';
      const [x, y, z] = v.project(isSource ? list[id].xyz : id === 'center' ? center : sun);
      const rect = [x - hit, y - hit, x + hit, y + hit];
      const active = id === place;
      const remove =
        (isSource && !close && !active) ||
        x < 17 ||
        x > w - 17 ||
        y < 17 ||
        y > h - 17 ||
        z < 0.075 ||
        used.some((r) => overlap(r, rect, 1));
      if (remove) {
        if (document.activeElement === button) container.parentElement.focus({ preventScroll: true });
        button.hidden = true;
        continue;
      }
      used.push(rect);
      candidates.push({ ...entry, x, y, rect, id });
      button.hidden = false;
      button.classList.toggle('selected', active);
      button.style.transform = 'translate3d(' + dp(x - hit) + 'px,' + dp(y - hit) + 'px,0)';
    }
    let lines = '';
    for (const { tag, len: original, x, y, rect, id } of candidates) {
      const smallLabel = (compact && w < 500) || (w <= 620 && h < 210);
      const len = smallLabel ? Math.round(original * 0.89) : original;
      const half = smallLabel ? 11 : 13;
      const sign = id === 'center' || x > w * 0.75 || id === 1 ? -1 : 1;
      let found = false;
      // Test both sides, then alternate heights, before eliding just the label.
      const options = [
        [sign, -1],
        [-sign, -1],
        [sign, 1],
        [-sign, 1],
        [sign, 0],
        [-sign, 0],
        [0, -1],
        [0, 1],
      ];
      if (compact)
        options.push(
          [-0.55, -1.12],
          [0.55, -1.12],
          [-0.55, 1.12],
          [0.55, 1.12],
          [0, 0.85],
          [0, -0.85],
          [0.86, 0],
          [-0.86, 0],
          [0.19, 1.35],
          [-0.19, 1.35],
          [0.19, -1.35],
          [-0.19, -1.35],
          [0, -0.61],
          [0, 0.61],
          [0.61, 1.78],
          [-0.61, 1.78],
          [0.61, -1.78],
          [-0.61, -1.78],
          [0, 1.6],
          [0, -1.6],
        );
      for (const [sx, sy] of options) {
        const a = x + sx * (len / 2 + 25),
          b = y + sy * (sx === 0 ? 42 : 33);
        const r = [a - len / 2, b - half, a + len / 2, b + half];
        if (
          r[0] < 5 ||
          r[2] > w - 5 ||
          r[1] < 5 ||
          r[3] > h - 5 ||
          used.some((t) => t !== rect && overlap(r, t, 4))
        )
          continue;
        const tx = a - sx * (len / 2 - 2),
          ty = b - sy * 7;
        const distance = Math.hypot(tx - x, ty - y);
        lines +=
          'M' +
          coord(x + (11 * (tx - x)) / distance, y + (11 * (ty - y)) / distance) +
          'L' +
          coord(tx, ty);
        tag.style.transform = 'translate(' + dp(a - x) + 'px,' + dp(b - y) + 'px) translate(-50%,-50%)';
        used.push(r);
        found = true;
        break;
      }
      tag.hidden = !found;
    }
    pen.setAttribute('d', lines);
  };
}

// These two calculations have deliberately separate inputs. Neither creates
// audio, assigns synthetic sources to sky pixels or models a moving detector.
const constants = {
  c: 299792458,
  G: 6.6743e-11,
  GM_sun: 1.3271244e20,
  pc: (648000 / Math.PI) * 149597870700,
};
function radiation(star, pc) {
  const { c, G, GM_sun, pc: parsec } = constants;
  const [u, v] = star.masses_solar;
  const eta = (u * v) / (u + v) ** 2;
  const speed = ((GM_sun * (u + v) * 2 * Math.PI) / star.period_s) ** (1 / 3);
  const power = (((32 / 5) * eta ** 2 * c ** 5) / G) * (speed / c) ** 10;
  return { luminosity_W: power, meanFlux_W_m2: power / (4 * Math.PI * (pc * parsec) ** 2) };
}
// Evaluate the pre-existing annual mean spectral *shape* against linear df.
// Units here are mHz. The common coefficient cancels on normalization.
const band = { min: 0.4, max: 6, years: 4, alpha: 1.52, kneeWidth: 0.51 };
function spectrum() {
  const { min, max, years, alpha, kneeWidth } = band;
  const f1 = 1000 * 10 ** -2.71 * years ** -0.24;
  const fk = 1000 * 10 ** -2.44 * years ** -0.21;
  const shape = (x) =>
    x ** (5 / 3) * Math.exp(-((x / f1) ** alpha)) * (1 + Math.tanh((fk - x) / kneeWidth));
  const bend = (x) => Math.tanh((x - 1.65) / 1.15);
  const audio = (x) => 55 * (1800 / 55) ** ((bend(x) - bend(min)) / (bend(max) - bend(min)));
  // For the interactive illustration only. RC6's audio synthesis and bins
  // keep their original grid and are never recomputed from this drawing.
  const count = 16384,
    step = (max - min) / count;
  const values = new Float64Array(count + 1);
  let last = shape(min),
    peak = last;
  for (let k = 1; k <= count; k++) {
    const value = shape(min + k * step);
    values[k] = values[k - 1] + (step * (last + value)) / 2;
    peak = Math.max(peak, value);
    last = value;
  }
  const total = values[count];
  return {
    peak: peak / total,
    read(x) {
      if (x < min || x > max || !Number.isFinite(x)) throw RangeError('Frequency outside model');
      const u = (x - min) / step,
        i = Math.min(count - 1, Math.floor(u));
      const area = (values[i] + (u - i) * (values[i + 1] - values[i])) / total;
      return { mHz: x, density: shape(x) / total, area, Hz: audio(x) };
    },
  };
}

// The energy calculation is independent of the optical and foreground maps.
function readingPower(box, source, star) {
  const disclosure = document.createElement('details');
  disclosure.id = 'radiation';
  const power = radiation(star, source.d);
  const ratio = (source.parallax[0] / source.stellar[0]) ** 2;
  const format = (n) => {
    const [mantissa, exponent] = n.toExponential(1).split('e');
    return mantissa + ' × 10<sup>' + Number(exponent) + '</sup>';
  };
  disclosure.innerHTML =
    '<summary>Would the sound get quieter?</summary>' +
    '<p>On this record, no. We set the level of each part by design. Changing a distance only changes the map and this calculation.</p>' +
    '<p>In space, doubling the distance spreads the same energy over four times the area. Holding the orbit and masses fixed, the stellar distance gives <b>' +
    ratio.toFixed(2) +
    ' times</b> the mean energy flux at the Gaia-based distance.</p>' +
    '<p>For a circular orbit at the selected estimate, the pair radiates about <b>' +
    format(power.luminosity_W) +
    ' W</b> in gravitational waves. The average flux over a sphere at that distance is about <b>' +
    format(power.meanFlux_W_m2) +
    ' W/m²</b>.</p>' +
    '<p>These are model values using central estimates. The flux in a particular direction depends on orientation. A detector also has its own response. Neither quantity here sets the pitch or volume.</p>';
  box.append(disclosure);
}
let shape;
function showSpectrum(box, selection) {
  const model = (shape ||= spectrum());
  const { min, max } = band;
  const wid = 350,
    amp = 104,
    base = 111;
  const plot = document.createElement('div');
  plot.className = 'foreground';
  plot.innerHTML =
    '<p>The soft background has a pattern. Drag across the curve to see where the model concentrates its power.</p>' +
    '<div class="chartTicks"><span>Relative power per mHz</span><span>Linear scale</span></div>' +
    '<svg class="freqPlot" viewBox="0 0 350 114" preserveAspectRatio="none" aria-hidden="true">' +
    '<defs><linearGradient id="aurora" x1="0" x2="0" y1="0" y2="1">' +
    '<stop offset="0" stop-color="#f8c677" stop-opacity=".5"/><stop offset="1" stop-color="#f8c677" stop-opacity=".04"/>' +
    '</linearGradient></defs><path class="area" fill="url(#aurora)"/>' +
    '<path class="spectrumShape" fill="none" stroke="#e8bd78" stroke-width="1.7"/>' +
    '<path class="spectrumMarker" stroke="#fff3db" stroke-width="1.1"/><circle r="3.3" fill="#fff3db"/></svg>' +
    '<div class="chartTicks"><span>0.4 mHz</span><span>6 mHz</span></div>' +
    '<input aria-label="Gravitational-wave frequency" id="readFrequency" type="range" min=".4" max="6" step=".001" value="1.65">' +
    '<dl class="readout"><dt>Wave frequency</dt><dd></dd><dt>Power below it</dt><dd></dd><dt>Mapped pitch · M3</dt><dd></dd></dl>' +
    '<div id="references" role="group" aria-label="Use a pair’s frequency for comparison"></div>' +
    '<p id="readingNote"></p>';
  const input = plot.querySelector('input'),
    buttons = plot.querySelector('#references');
  const data = plot.querySelectorAll('dd');
  const marker = plot.querySelector('.spectrumMarker'),
    point = plot.querySelector('circle');
  const coord = (d) => [(wid * (d.mHz - min)) / (max - min), base - (amp * d.density) / model.peak];
  const line = Array.from({ length: 351 }, (_, i) =>
    coord(model.read(min + (i * (max - min)) / 350))
      .map((z) => z.toFixed(2))
      .join(' '),
  ).join('L');
  plot.querySelector('.spectrumShape').setAttribute('d', 'M' + line);
  const area = plot.querySelector('.area');
  area.setAttribute('d', 'M0 ' + base + 'L' + line + 'L350 ' + base + 'Z');
  function update(choice = null) {
    const s = stars[choice];
    if (s) input.value = s.fGW_mHz.toFixed(3);
    const row = model.read(input.valueAsNumber);
    const [x, y] = coord(row);
    marker.setAttribute('d', 'M' + x + ' 1V' + base);
    point.setAttribute('cx', x);
    point.setAttribute('cy', y);
    area.style.clipPath = 'inset(0 ' + (100 - (x / wid) * 100) + '% 0 0)';
    input.style.setProperty('--value', (x / wid) * 100 + '%');
    data[0].textContent = row.mHz.toFixed(3) + ' mHz';
    data[1].textContent =
      row.area > 0.9995 && row.mHz < max ? '>99.95%' : (row.area * 100).toFixed(1) + '%';
    data[2].textContent = row.Hz.toFixed(1) + ' Hz';
    input.setAttribute(
      'aria-valuetext',
      Array.from(data, (q) => q.previousElementSibling.textContent + ' ' + q.textContent).join('. '),
    );
    Array.from(buttons.children).forEach((button, i) =>
      button.setAttribute('aria-pressed', String(choice === i)),
    );
    plot.querySelector('#readingNote').textContent = s
      ? 'The cursor uses the predicted wave frequency of ' +
        s.source +
        ' as a landmark. Its separate sound layer is centered at ' +
        s.center_Hz.toFixed(1) +
        ' Hz by design. The curve describes the crowd.'
      : 'Use a pair’s frequency as a reference. The curve describes a simulated population. It cannot locate an individual star.';
  }
  for (const [i, s] of stars.entries()) {
    const b = document.createElement('button');
    b.textContent = s.source.split(' ')[1];
    b.setAttribute('aria-label', 'Mark the frequency of ' + s.source);
    b.onclick = () => update(i);
    buttons.append(b);
  }
  const curve = plot.querySelector('.freqPlot');
  const sample = (e) => {
    const r = curve.getBoundingClientRect();
    input.value = (min + (max - min) * Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))).toFixed(
      3,
    );
    update();
  };
  curve.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    curve.setPointerCapture(e.pointerId);
    input.focus({ preventScroll: true });
    sample(e);
  };
  curve.onpointermove = (e) => {
    if (curve.hasPointerCapture(e.pointerId)) sample(e);
  };
  input.oninput = () => update();
  box.append(plot);
  update(selection);
}

const layout="<div\n  class=\"viewport\"\n  id=\"viewport\"\n  tabindex=\"0\"\n  role=\"group\"\n  aria-label=\"Milky Way map\"\n  aria-describedby=\"mapKeys\"\n>\n  <canvas id=\"space3d\" aria-hidden=\"true\" hidden></canvas>\n  <canvas id=\"space2d\" aria-hidden=\"true\" hidden></canvas>\n  <div id=\"etch\" aria-hidden=\"true\"></div>\n  <div id=\"wash\" aria-hidden=\"true\"></div>\n  <svg id=\"sight\" aria-hidden=\"true\" focusable=\"false\"></svg>\n  <div id=\"landmarks\"></div>\n</div>\n<p class=\"sr\" id=\"mapKeys\">\n  Use arrow keys to rotate or Shift and arrows to pan. Plus and minus change scale. Home resets the view.\n  Use Places to choose a destination.\n</p>\n<div id=\"heading\">\n  <div class=\"gEyebrow\">\n    <button id=\"stepBack\" hidden aria-label=\"Back one stop\">←</button\n    ><span id=\"gLabel\">CSA 001 · Galaxy Explorer</span>\n  </div>\n  <h2 id=\"gTitle\" tabindex=\"-1\" aria-live=\"polite\">The Milky Way</h2>\n  <p id=\"gSubtitle\"></p>\n</div>\n<div class=\"mapTools\" role=\"group\" aria-label=\"Map tools\">\n  <button id=\"places\" aria-haspopup=\"dialog\">\n    <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\">\n      <circle cx=\"12\" cy=\"12\" r=\"9\" />\n      <path d=\"m16 8-2.5 5.5L8 16l2.5-5.5Z\" /></svg\n    >Places\n  </button>\n  <button id=\"layers\" aria-haspopup=\"dialog\">\n    <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"m2 9 10-5 10 5-10 5ZM2 14l10 5 10-5\" /></svg\n    ><span>Layers</span>\n  </button>\n  <button\n    id=\"mapHelp\"\n    aria-label=\"Map help and science\"\n    aria-haspopup=\"dialog\"\n    title=\"Map help and science\"\n  >\n    <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\">\n      <circle cx=\"12\" cy=\"12\" r=\"9\" />\n      <path d=\"M12 16v-5m0-3v-.4\" stroke-width=\"2\" />\n    </svg>\n  </button>\n  <button id=\"focusMode\" aria-label=\"Focus view\" aria-pressed=\"false\" title=\"Focus view\">\n    <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6\" /></svg>\n  </button>\n</div>\n<div id=\"chartRail\">\n  <div class=\"cameraMarks\" role=\"group\" aria-label=\"Map camera\">\n    <button id=\"gMinus\" aria-label=\"Zoom map out\" title=\"Zoom out\">\n      <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h14\" /></svg>\n    </button>\n    <button id=\"gPlus\" aria-label=\"Zoom map in\" title=\"Zoom in\">\n      <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 12h14M12 5v14\" /></svg>\n    </button>\n    <button id=\"gReset\" aria-label=\"Reset map view\" title=\"Reset map view\">\n      <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M5 9a8 8 0 1 1-.2 5M4 4v6h6\" /></svg>\n    </button>\n    <button id=\"gRecenter\" hidden aria-label=\"Recenter\" title=\"Recenter\">\n      <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\">\n        <circle cx=\"12\" cy=\"12\" r=\"7\" />\n        <circle cx=\"12\" cy=\"12\" r=\"1.8\" />\n        <path d=\"M12 2v5m0 10v5M2 12h5m10 0h5\" />\n      </svg>\n    </button>\n  </div>\n  <button id=\"measure\" aria-haspopup=\"dialog\">\n    <span id=\"scaleRule\"></span><span id=\"scaleText\"></span>\n  </button>\n  <p id=\"gesture\"></p>\n</div>\n<button id=\"focusDetails\" hidden>Show details</button>\n<div class=\"placeNote\">\n  <p id=\"gText\"></p>\n  <div\n    class=\"destinations\"\n    id=\"targets\"\n    role=\"group\"\n    aria-label=\"Choose a pair of white dwarfs\"\n    hidden\n  ></div>\n  <div id=\"gActions\">\n    <button id=\"gMore\" aria-haspopup=\"dialog\" hidden></button>\n    <button id=\"gGuide\">\n      <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\">\n        <circle cx=\"5\" cy=\"18\" r=\"2.3\" />\n        <circle cx=\"19\" cy=\"6\" r=\"2.3\" />\n        <path d=\"M7.5 18H14a3 3 0 1 0 0-6h-4a3 3 0 1 1 0-6h6.5\" /></svg\n      ><span>Guided flight</span>\n    </button>\n    <button id=\"gSolo\" hidden></button>\n    <button id=\"gNext\">\n      <span>Find the Sun</span\n      ><svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"M3 12h17m-7-7 7 7-7 7\" /></svg>\n    </button>\n  </div>\n  <p id=\"gConnection\" hidden></p>\n</div>\n<div id=\"flight\" hidden>\n  <p class=\"gEyebrow\" id=\"leg\"></p>\n  <p id=\"flightStory\" aria-live=\"polite\"></p>\n  <div>\n    <button id=\"previousLeg\">Back</button><button id=\"toggleLeg\">Pause</button\n    ><button id=\"nextLeg\">Next</button><button id=\"endTrip\">End flight</button>\n  </div>\n</div>\n<div id=\"mapState\" role=\"status\" hidden>\n  <span></span><button id=\"useChartNow\" hidden>Use 2D</button><button id=\"mapAck\" hidden>OK</button>\n</div>\n<div class=\"sr\" id=\"mapAlert\" role=\"status\"></div>\n<dialog id=\"mapDialog\" aria-labelledby=\"dialogTitle\">\n  <div class=\"sheetHead\">\n    <h3 id=\"dialogTitle\"></h3>\n    <button id=\"sheetClose\" aria-label=\"Close\" autofocus>\n      <svg aria-hidden=\"true\" viewBox=\"0 0 24 24\"><path d=\"m6 6 12 12M6 18 18 6\" /></svg>\n    </button>\n  </div>\n  <div id=\"sheet\"></div>\n</dialog>\n";
// Lazy entry point. The only connection to sound is the original orbit
// inspector supplied in io. Camera events never write to the mix or clock.
export function enter(root, io) {
  root.innerHTML = layout;
  const el = (id) => root.querySelector('#' + id);
  const type = (id, txt) => {
    const node = el(id);
    if (node.textContent !== txt) node.textContent = txt;
  };
  const off = (id, b) => {
    el(id).hidden = !!b;
  };
  const surface = el('viewport'),
    panel = el('mapDialog');
  const settings = matchMedia('(prefers-reduced-motion: reduce)');
  let active = false,
    focus = false,
    awake = false,
    free = false,
    w = 1,
    h = 1,
    frame = 0,
    fly = null,
    afterMotion = 0;
  let place = 'home',
    camera = null,
    layer = 'light',
    flat = false,
    optics,
    chart,
    worker,
    preparing = 0;
  let zones = [],
    pendingZones = true,
    flatReason = '',
    tour = null,
    timer = 0,
    reduced = settings.matches;
  let outOfView = false,
    quality = 0,
    timings = [],
    last = 0,
    busyUntil = 0,
    releaseTimer = 0;
  let wantFlat = reduced || !!navigator.connection?.saveData;
  let attempts = 0,
    firstReveal = true,
    graphicsModule;
  const observed = (m) => stars.map((s) => locate(s, directions, m));
  const sources = { parallax: observed('parallax'), stellar: observed('stellar') };
  const displayed = sources.parallax.slice();
  const list = () => displayed;
  const here = () => (typeof place === 'number' ? list()[place] : null);
  // Named stops remember their last view, independently of the audio history.
  const trail = [];
  // Keyboard activation often removes the original button. Advance to the
  // first meaningful control at the destination. Keep pointer focus alone.
  function destinationFocus() {
    let node = surface;
    if (here()) node = el(focus ? 'focusDetails' : 'gMore');
    else if (!focus && place === 'sun') node = el('targets').firstElementChild;
    node.focus({ preventScroll: true });
  }
  function goTo(id, keyboard = false) {
    endFlight();
    if (id === 'home') trail.length = 0;
    else if (id !== place && camera) {
      trail.push({ id: place, camera: fly?.to || camera, free, w, h, flat });
      if (trail.length > 16) trail.shift();
    }
    goto(id);
    if (keyboard) destinationFocus();
  }
  function back(e) {
    endFlight();
    const previous = trail.pop();
    let dest = previous?.id ?? (here() ? 'sun' : 'home');
    if (plane() && (dest === 'face' || dest === 'side')) dest = 'home';
    const exact = previous?.free && previous.flat === flat && previous.w === w && previous.h === h;
    if (exact) {
      place = dest;
      move(previous.camera, 880);
      free = true;
      headings();
    } else goto(dest, 880);
    if (e?.detail === 0) destinationFocus();
    else surface.focus({ preventScroll: true });
  }
  const mark = markers(el('landmarks'), el('sight'), goTo);
  const coach = el('gGuide').querySelector('span'),
    proceed = el('gNext').querySelector('span');
  const plane = () => flat;
  const mapType = () =>
    plane()
      ? chart?.simple
        ? '2D · Landmarks'
        : '2D · Overhead chart'
      : layer === 'light'
        ? '3D · Starlight illustration'
        : '3D · Binary model';
  const labelPosition = () =>
    here()?.source ||
    {
      home: 'The Milky Way',
      sun: 'Near the Sun',
      center: 'Galactic center',
      face: 'Above the disk',
      side: 'Along the disk',
    }[place];
  const say = (x) => type('mapAlert', x);
  const short = (s) => s.source.split(' ')[1];
  const number = (d) => d.toLocaleString('en-US');
  function updateCameraLabel() {
    const show = free && !tour && place !== 'home';
    const perspective = place === 'face' || place === 'side';
    off('gRecenter', !show);
    if (show) {
      const hint = 'Recenter · ' + labelPosition();
      el('gRecenter').title = hint;
      el('gRecenter').setAttribute('aria-label', hint);
    }
    type('gTitle', show && perspective ? 'The Milky Way' : labelPosition());
    if (show && perspective && !plane() && layer === 'light')
      type('gText', 'Find the Sun or choose a new view in Places.');
    pendingZones = true;
  }
  function userCamera() {
    if (free) return;
    free = true;
    updateCameraLabel();
  }
  function readMix() {
    if (!active || !here()) return;
    const { label, explanation } = io.action(place);
    type(
      'gSolo',
      label.startsWith('Raise') ? 'Open fader' : label.startsWith('Load') ? 'Load H1 mix' : label,
    );
    el('gSolo').title = label;
    type('gConnection', explanation);
    pendingZones = true;
  }
  function headings() {
    const s = here(),
      g = !!tour,
      binaries = !!plane() || layer === 'binary';
    root.classList.toggle('binary', binaries);
    root.classList.toggle('detail', !!s);
    root.classList.toggle('atSun', place === 'sun');
    root.classList.toggle('guided', g);
    type('gLabel', mapType());
    type(
      'gSubtitle',
      s
        ? number(s.d) + ' ± ' + number(s.sigma) + ' pc from the Sun'
        : place === 'sun'
          ? '8.15 kpc from the Galactic center'
          : binaries
            ? plane() && chart?.simple
              ? 'Named positions only'
              : 'Simulated double white dwarfs'
            : '',
    );
    off('gSubtitle', !el('gSubtitle').textContent);
    off('stepBack', place === 'home' || g);
    off('gMore', !s);
    off('gSolo', !s);
    off('gGuide', !!s || place === 'sun');
    off('gNext', place === 'sun');
    off('gConnection', !s);
    off('targets', place !== 'sun');
    coach.textContent = reduced || plane() ? 'Map guide' : 'Guided flight';
    if (s) {
      type('gMore', s.method === 'parallax' ? 'Gaia + prior · compare' : 'Stellar model · compare');
      type(
        'gText',
        'The capped line shows distance uncertainty. One orbit takes ' +
          (stars[place].period_s / 60).toFixed(1) +
          ' minutes.',
      );
      proceed.textContent = 'Enter orbit';
      readMix();
    } else {
      type(
        'gText',
        place === 'sun'
          ? 'Choose a pair of white dwarfs.'
          : place === 'center'
            ? 'A dense bulge surrounds the center. The Sun is partway out in the disk.'
            : plane() && chart?.simple
              ? 'Find our Sun and three known pairs of white dwarfs.'
              : binaries
                ? 'Each dot is a simulated pair. The background sound uses a separate model.'
                : place === 'face'
                  ? 'Arms wind out from the center. Their shape here is an artistic reconstruction.'
                  : place === 'side'
                    ? 'Dust hides the glow of distant stars. Gravitational waves pass through.'
                    : 'Our Sun orbits about 26,600 light-years from the center of this galaxy.',
      );
      proceed.textContent = 'Find the Sun';
    }
    off('flight', !g);
    type('gesture', plane() ? 'Drag to pan' : 'Drag to turn · Pinch or scroll to zoom');
    type(
      'mapKeys',
      (plane() ? 'Arrow keys pan.' : 'Arrow keys rotate. Shift and arrows pan.') +
        ' Plus and minus zoom. Home resets the view. Enter opens Places.',
    );
    el('focusMode').setAttribute('aria-pressed', String(focus));
    el('focusMode').setAttribute('aria-label', focus ? 'Exit focus view' : 'Focus view');
    el('focusMode').title = focus ? 'Exit focus view' : 'Focus view';
    off('focusDetails', !(s && focus));
    if (s) type('focusDetails', 'About ' + short(s) + ' ↗');
    updateCameraLabel();
  }
  function planned(id) {
    const base = composition(id);
    if (id !== 'sun' && typeof id !== 'number') return base;
    // Compute a single frame for both estimates before the flight.
    readZones();
    return fitPositions(base, w, h, !!plane(), id, sources, zones);
  }
  function composition(id) {
    const s = typeof id === 'number' ? sources.parallax[id] : null;
    const aspect = Math.max(w, h) / Math.min(w, h);
    const lens = 0.96 * Math.max(w, h);
    // Keep the same scientific locations. Only the lens and composition
    // change when the player leaves a shallow or very narrow window.
    const shallow = w > 2 * h,
      small = h < 505 && w <= 760;
    const sw = Math.min(w * 0.246, h * (shallow ? 0.27 : small ? 0.141 : 0.182));
    if (plane()) {
      if (s) {
        const f = id === 2 && shallow ? 1.05 : 0.7;
        return chartPose(add(mul(s.xyz, f), mul(sun, 1 - f)), lens / Math.min(w * 0.254, h * 0.183));
      }
      if (id === 'sun')
        return chartPose(
          add(sun, [shallow ? 0.16 : 0, 0.75, 0]),
          lens / Math.min(w * 0.286, h * (shallow ? 0.3 : small ? 0.142 : 0.228)),
        );
      return chartPose(center, id === 'center' ? 12 * aspect : 35 * aspect);
    }
    if (id === 'sun')
      return {
        target: add(sun, [0, 0.52, small || shallow ? 0.39 : 0.63]),
        yaw: 2.145,
        alt: small || shallow ? 0.705 : 0.65,
        roll: 0.17,
        d: lens / sw,
      };
    if (s) {
      const direction = [2.62, 1.65, 2.54][id];
      const f = id === 2 && shallow ? 1.02 : 0.72;
      return {
        target: add(mul(s.xyz, f), mul(sun, 1 - f)),
        alt: id === 1 ? 0.58 : 0.24,
        yaw: direction,
        roll: id === 0 ? 0.54 : 0.15,
        d: lens / Math.min(w * (id === 0 ? 0.181 : 0.245), h * (id === 0 ? 0.145 : 0.235)),
      };
    }
    if (id === 'center')
      return { ...pose('above', w, h), d: 14 * Math.max(1, aspect * 0.61), alt: 0.395, roll: 0.16 };
    if (id === 'face') return { ...pose(id, w, h), yaw: 1.82 };
    if (id === 'home' && w > h)
      return { ...pose('hero', w, h), roll: clamp((1.12 * (h - 132)) / w, 0.055, 0.446) };
    return pose(id === 'home' ? 'hero' : id, w, h);
  }
  function move(target, duration = 1280) {
    free = false;
    if (!camera || reduced || plane() || duration === 0 || !active) {
      camera = target;
      fly = null;
    } else fly = { start: performance.now(), from: camera, to: target, duration };
    request();
  }
  function goto(id, duration) {
    place = id;
    free = false;
    headings();
    move(planned(id), duration);
  }
  function stopMoving() {
    if (fly) {
      fly = null;
      userCamera();
    }
    endFlight();
  }
  function focusToggle(b) {
    focus = b;
    document.body.classList.toggle('skyFocus', b);
    document.querySelector('.mast').inert = b;
    headings();
    resize();
  }
  const release = controls(surface, {
    stop() {
      stopMoving();
      request();
    },
    drag(dx, dy, pan, factor) {
      if (!camera) return;
      stopMoving();
      userCamera();
      camera = cameraDrag(camera, dx, dy, w, h, pan || plane());
      if (factor !== 1) camera = zoom(camera, factor);
      motion();
    },
    zoom(factor) {
      if (!camera) return;
      stopMoving();
      userCamera();
      camera = zoom(camera, factor);
      motion();
    },
    finish() {
      request();
    },
    reset() {
      goTo('home');
    },
    places() {
      sheet('places');
    },
  });
  function motion() {
    busyUntil = performance.now() + 118;
    clearTimeout(afterMotion);
    afterMotion = setTimeout(request, 140);
    request();
  }
  function resize() {
    if (!active) return;
    const { width: nextW, height: nextH } = surface.getBoundingClientRect();
    if (!nextW || !nextH) return;
    if (w !== nextW || h !== nextH || !camera) {
      w = nextW;
      h = nextH;
      if (!free) {
        fly = null;
        camera = planned(place);
      }
    }
    pendingZones = true;
    request();
  }
  new ResizeObserver(resize).observe(surface);
  const occupied = ['heading', 'chartRail', 'flight', 'mapState', 'gMore', 'focusDetails'];
  const ui = occupied.map(el).concat(Array.from(root.querySelectorAll('.placeNote,.mapTools')));
  const uiObserver = new ResizeObserver(() => {
    pendingZones = true;
    // A label resizing can move a leader line, never the disk behind it.
    if (!frame && !fly) refreshLandmarks();
  });
  for (const node of ui) uiObserver.observe(node);
  function readZones() {
    const rect = surface.getBoundingClientRect();
    zones = ui
      .filter((node) => node.id !== 'mapState')
      .map((node) => {
        const b = node.getBoundingClientRect();
        if (!b.width || !b.height) return null;
        const x = node.id === 'gMore' ? 19 : 5;
        return [
          b.left - rect.left - x,
          b.top - rect.top - 4,
          b.right - rect.left + x,
          b.bottom - rect.top + 4,
        ];
      })
      .filter(Boolean);
    pendingZones = false;
  }
  function placeLandmarks(v) {
    const close =
      (place === 'sun' && !fly) || !!here() || (v.scale > Math.min(w, h) * 0.116 && place !== 'center');
    mark(v, list(), place, close, zones);
  }
  function refreshLandmarks() {
    // Distance, two error endpoints, label and selection share one update.
    // There is no reason to wait for an animation frame or resample the dust.
    if (!active || !awake || outOfView || document.hidden || !camera || !root.dataset.ready) return;
    if (pendingZones) readZones();
    placeLandmarks(plane() ? chartView(camera, w, h) : view(camera, w, h));
  }
  // Frames are demand-driven. Moving opens a short low-cost pass. At rest
  // paint exactly one fine pass and retain the compositor's last frame.
  function request() {
    if (!frame && active && awake && !outOfView && !document.hidden && camera && (plane() || optics))
      frame = requestAnimationFrame(paint);
  }
  const grades = [
    { limit: 1260000, ratio: 1, steps: 34, sample: 1 },
    { limit: 760000, ratio: 0.87, steps: 25, sample: 0.75 },
    { limit: 410000, ratio: 0.71, steps: 18, sample: 0.5 },
    { limit: 215000, ratio: 0.56, steps: 12, sample: 0.25 },
  ];
  function grade(t) {
    if (last) {
      const dt = t - last;
      if (dt > 0) timings.push(dt);
      const severe = timings.length >= 7 && timings.slice(-7).every((x) => x > 60);
      if (timings.length >= 12 || severe) {
        const mean = timings.reduce((a, b) => a + b, 0) / timings.length;
        const slow = timings.filter((dt) => dt > 26).length;
        if (severe && quality < 3) quality = 3;
        else if ((mean > 22 || slow >= 3) && quality < 3) quality++;
        else if ((severe || mean > 68) && quality === 3) {
          useChart('This view was running slowly. The overhead chart keeps the player responsive.');
          return;
        }
        timings = [];
      }
    }
    last = t;
  }
  function paint(now) {
    frame = 0;
    if (!active || !awake || document.hidden || outOfView || !camera) return;
    if (fly) {
      const k = clamp((now - fly.start) / fly.duration, 0, 1);
      camera = mixPose(fly.from, fly.to, k);
      if (k === 1) {
        camera = fly.to;
        fly = null;
      }
    }
    const moving = !!fly || now < busyUntil;
    if (!plane() && moving) grade(now);
    else last = 0;
    const v = plane() ? chartView(camera, w, h) : view(camera, w, h);
    if (pendingZones) readZones();
    if (plane()) {
      if (!chart) return;
      chart(v, moving);
    } else if (optics) {
      const g = grades[quality];
      const limit = moving ? g.limit * (io.playing() ? 0.83 : 1) : quality < 2 ? 3700000 : 1570000;
      const ratio = Math.min(moving ? g.ratio : 1.75, devicePixelRatio, Math.sqrt(limit / (w * h)));
      try {
        optics.draw(
          v,
          layer === 'light' ? 1 : 0,
          ratio,
          moving ? g.steps : quality < 2 ? 86 : 52,
          layer === 'light' && moving ? g.sample : 1,
        );
      } catch {
        useChart('The 3D scene could not draw. Showing the overhead chart.');
        return;
      }
    } else return;
    if (root.sleeve && !root.dataset.ready) {
      if (plane()) root.sleeve.cleanup();
      else root.sleeve.reveal();
    }
    root.dataset.ready = plane() ? '2d' : '3d';
    root.dataset.quality = quality;
    root.dataset.moving = moving ? 'yes' : 'no';
    root.dataset.place = place;
    root.dataset.layer = plane() ? 'binary' : layer;
    placeLandmarks(v);
    const max = (w > 650 ? 104 : 74) / v.scale;
    const exponent = 10 ** Math.floor(Math.log10(max));
    const distance = ([5, 2, 1].find((n) => n * exponent <= max) || 1) * exponent;
    el('scaleRule').style.width = (distance * v.scale).toFixed(4) + 'px';
    const s = distance >= 1 ? distance + ' kpc' : Math.round(1000 * distance) + ' pc';
    type('scaleText', s);
    const scaleName = s + (plane() ? ' in the Galactic plane' : ' at the camera focus');
    const caption = 'Where am I? · ' + scaleName;
    if (el('measure').title !== caption) {
      el('measure').title = caption;
      el('measure').setAttribute('aria-label', caption);
    }
    if (fly) request();
  }
  function message(msg, action) {
    off('mapState', !msg);
    el('mapState').querySelector('span').textContent = msg;
    off('useChartNow', action !== '2d');
    off('mapAck', action !== 'ok');
    pendingZones = true;
  }
  function clearLoad() {
    ++attempts;
    clearTimeout(preparing);
    preparing = 0;
    if (worker) worker.terminate();
    worker = null;
  }
  function freeGraphics() {
    clearLoad();
    if (optics) optics.dispose();
    optics = null;
    if (!flat) delete root.dataset.ready;
    el('space3d').width = el('space3d').height = 1;
  }
  function useChart(reason = '') {
    stopMoving();
    firstReveal = false;
    wantFlat = true;
    flat = true;
    freeGraphics();
    flatReason = reason;
    try {
      chart ||= prepareChart(el('space2d'));
    } catch {
      chart = prepareGrid(el('sight'));
      reason = 'Showing an outline and named landmarks only. Use Places to visit each pair.';
      flatReason = reason;
    }
    off('space3d', true);
    off('space2d', !!chart.simple);
    message(reason, 'ok');
    goto(place === 'face' || place === 'side' ? 'home' : place, 0);
  }
  async function prepare() {
    if (!active || !awake || preparing || optics || document.hidden) return;
    if (wantFlat) {
      if (!flat) useChart();
      return;
    }
    const seq = ++attempts;
    const node = el('space3d');
    message('Opening the star field…', '2d');
    try {
      const gl = node.getContext('webgl2', {
        antialias: false,
        powerPreference: 'low-power',
        alpha: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
      });
      if (!gl || gl.isContextLost()) throw Error('Unavailable');
      worker = new Worker(new URL('./field-worker.mjs', import.meta.url), { type: 'module' });
      const loaded = new Promise((ok, fail) => {
        worker.onmessage = (e) => (e.data.error ? fail(Error(e.data.error)) : ok(e.data));
        worker.onerror = (e) => {
          e.preventDefault();
          fail(Error('Worker failed'));
        };
        worker.onmessageerror = fail;
      });
      const [api, { field, clouds }] = await Promise.race([
        Promise.all([graphicsModule || import('./optical.mjs?v=' + seq), loaded]),
        new Promise((_, fail) => {
          preparing = setTimeout(() => fail(Error('Load timeout')), 10000);
        }),
      ]);
      if (seq !== attempts) return;
      const leavingChart = flat;
      graphicsModule = api;
      optics = api.renderer(node, field, clouds);
      clearLoad();
      flat = false;
      flatReason = '';
      quality = 0;
      timings = [];
      last = 0;
      chart?.discard?.();
      if (chart?.simple) chart.clear();
      off('space2d', true);
      off('space3d', false);
      message('');
      if (
        firstReveal &&
        place === 'home' &&
        !free &&
        !reduced &&
        !flatReason &&
        !tour &&
        attempts === 2
      ) {
        const target = planned(place);
        camera = {
          ...target,
          d: target.d * 0.71,
          alt: 0.079,
          yaw: target.yaw - 0.14,
          roll: target.roll + 0.071,
        };
        if (root.sleeve) {
          const bounds = surface.getBoundingClientRect();
          const u = root.sleeve.x - bounds.x - w / 2,
            v = root.sleeve.y - bounds.y - h / 2;
          // Pan toward the existing jacket while correcting for the vertical
          // component of that pan in the rolled frame. Avoid crossing the disk.
          camera.roll = 0.675;
          camera.d = target.d * 0.72;
          camera.alt =
            0.142 -
            Math.atan((u * Math.sin(camera.roll) + v * Math.cos(camera.roll)) / (0.96 * Math.max(w, h)));
          camera = cameraDrag(camera, u, v, w, h, true);
        }
        headings();
        move(target, 1280);
      } else if (!camera || !free || leavingChart) goto(place, 0);
      else {
        headings();
        request();
      }
      firstReveal = false;
    } catch {
      if (seq === attempts)
        useChart('3D could not open. Showing the overhead chart. Retry 3D in Layers.');
    }
  }
  el('space3d').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (!flat) useChart('3D graphics were interrupted. Your selection is safe in the overhead chart.');
  });
  el('space3d').addEventListener('webglcontextrestored', () => {
    if (flat && active) message('3D is available again in Layers.', 'ok');
  });
  function freeze() {
    chart?.discard?.();
    root.sleeve?.cleanup();
    awake = false;
    release();
    clearLoad();
    clearTimeout(afterMotion);
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    busyUntil = 0;
    if (fly) {
      camera = fly.to;
      fly = null;
    }
    if (tour) pauseFlight();
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => {
      if (!awake && optics) freeGraphics();
    }, 30000);
  }
  function wake() {
    if (!active || document.hidden || outOfView) return;
    clearTimeout(releaseTimer);
    awake = true;
    resize();
    prepare();
    request();
  }
  function setVisible(next, target = null) {
    if (active === next) {
      if (active && target !== null && target !== place) goto(target, 0);
      return;
    }
    active = next;
    if (active) {
      outOfView = false;
      if (target !== null && target !== place) {
        place = target;
        free = false;
        camera = null;
      }
      headings();
      wake();
    } else {
      if (panel.open) panel.close();
      if (focus) focusToggle(false);
      endFlight();
      freeze();
    }
  }
  settings.addEventListener('change', (e) => {
    reduced = e.matches;
    if (reduced) {
      if (active) useChart();
      else {
        wantFlat = true;
        freeGraphics();
      }
    }
    if (active) headings();
  });
  document.addEventListener('visibilitychange', () => {
    if (active) {
      if (document.hidden) freeze();
      else wake();
    }
  });
  window.addEventListener('pageshow', () => {
    if (active) wake();
  });
  window.addEventListener('pagehide', () => {
    if (active) freeze();
  });
  if (window.IntersectionObserver)
    new IntersectionObserver(([entry]) => {
      if (!active) return;
      outOfView = !entry.isIntersecting;
      if (outOfView) freeze();
      else if (!awake) wake();
    }).observe(surface);
  el('mapAck').onclick = () => {
    message('');
    surface.focus({ preventScroll: true });
    request();
  };
  el('useChartNow').onclick = () => useChart();
  // A flight changes the viewpoint only. Manual input interrupts instantly.
  function itinerary() {
    const stops = plane()
      ? [
          [
            'home',
            chart?.simple
              ? 'The Sun lies in the disk of our galaxy. The circles mark distances of 5, 10 and 15 kpc from its center.'
              : 'Here we look down on the disk. These points sample a model of where pairs of white dwarfs could live.',
          ],
          [
            'center',
            'The central concentration is called the bulge. This chart flattens height onto the disk.',
          ],
        ]
      : [
          [
            'face',
            layer === 'light'
              ? 'Seen from above, our galaxy has a central bar and winding arms. This view is an illustration.'
              : 'The pale points show where pairs of white dwarfs might live in a model disk and bulge.',
          ],
          [
            'side',
            layer === 'light'
              ? 'Seen edge-on, dust cuts a dark lane through the starlight. It lets gravitational waves through.'
              : 'Turn the disk sideways and the bulge stands out. These are simulated locations.',
          ],
        ];
    return [
      ...stops,
      [
        'sun',
        'The Sun marks our place in the disk. The three names nearby belong to real pairs we know from starlight.',
      ],
      [
        0,
        'Two dense stellar cores orbit each other in under seven minutes. Follow them into a smaller world to see how their motion shapes a pulse.',
      ],
    ];
  }
  function startFlight(e) {
    if (focus) focusToggle(false);
    trail.length = 0;
    tour = { stops: itinerary(), i: 0, paused: !!plane() || reduced };
    leg(0);
    if (e?.detail === 0) el(tour.paused ? 'nextLeg' : 'toggleLeg').focus({ preventScroll: true });
  }
  function leg(i) {
    clearTimeout(timer);
    if (!tour) return;
    if (i >= tour.stops.length) {
      endFlight();
      io.orbit(0, !!plane());
      return;
    }
    tour.i = Math.max(0, i);
    const [dest, story] = tour.stops[tour.i];
    goto(dest, tour.paused ? 0 : 2420);
    type('leg', 'Guided route · ' + (tour.i + 1) + ' / ' + tour.stops.length);
    type('flightStory', story);
    type('nextLeg', i === tour.stops.length - 1 ? 'Enter orbit →' : 'Next →');
    type('toggleLeg', tour.paused ? 'Resume' : 'Pause');
    off('toggleLeg', plane() || reduced);
    el('previousLeg').disabled = tour.i === 0;
    if (!tour.paused) timer = setTimeout(() => leg(i + 1), i === tour.stops.length - 1 ? 10300 : 9000);
    pendingZones = true;
  }
  function pauseFlight() {
    if (!tour) return;
    clearTimeout(timer);
    tour.paused = true;
    if (fly) {
      tour.rest = fly.to;
      fly = null;
      free = true;
      request();
    }
    type('toggleLeg', 'Resume');
  }
  function endFlight() {
    if (!tour) return;
    clearTimeout(timer);
    tour = null;
    headings();
    request();
  }
  el('gGuide').onclick = startFlight;
  el('endTrip').onclick = () => {
    stopMoving();
    surface.focus({ preventScroll: true });
  };
  el('previousLeg').onclick = () => {
    tour.rest = null;
    leg(tour.i - 1);
  };
  el('nextLeg').onclick = () => {
    tour.rest = null;
    leg(tour.i + 1);
  };
  el('toggleLeg').onclick = () => {
    if (!tour.paused) {
      pauseFlight();
      return;
    }
    if (tour.rest) {
      move(planned(place));
      tour.rest = null;
    }
    tour.paused = false;
    type('toggleLeg', 'Pause');
    timer = setTimeout(() => leg(tour.i + 1), 8000);
  };
  function openPlace(id, keyboard) {
    if (id === 'orbits' || id === 'tour' || id === 'trace') io.route(id);
    else if (id === 'cover') io.cover();
    else goTo(id, keyboard);
  }
  function chooseLayer(id) {
    if (id === 'flat') {
      useChart();
      return;
    }
    layer = id;
    if (plane()) {
      wantFlat = false;
      prepare();
      return;
    }
    headings();
    request();
  }
  function sheet(kind) {
    stopMoving();
    const box = el('sheet');
    box.replaceChildren();
    function textNote(message) {
      const p = document.createElement('p');
      p.textContent = message;
      box.append(p);
    }
    function subtitle(t) {
      const p = document.createElement('h4');
      p.textContent = t;
      box.append(p);
    }
    function act(title, small, action, checked) {
      const b = document.createElement('button');
      b.className = 'item';
      const main = document.createElement('span');
      main.textContent = title;
      b.append(main);
      const extra = document.createElement('small');
      extra.textContent = small;
      b.append(extra);
      if (typeof checked === 'boolean') b.setAttribute('aria-pressed', String(checked));
      b.onclick = (e) => {
        panel.close();
        action(e.detail === 0);
      };
      box.append(b);
    }
    if (kind === 'places') {
      type('dialogTitle', 'Places');
      const node = (id, title, hint) =>
        act(title, hint, (keyboard) => openPlace(id, keyboard), place === id);
      node('home', 'The Milky Way', 'Overview');
      if (!plane()) {
        node('face', 'Above the disk', 'Top view');
        node('side', 'Along the disk', 'Edge view');
      }
      node('center', 'Galactic center', 'Bulge');
      node('sun', 'Near the Sun', 'Three pairs');
      subtitle('Double white dwarfs');
      for (const [i, s] of stars.entries())
        node(i, s.source, (s.period_s / 60).toFixed(1) + ' min orbit');
      subtitle('Orientation');
      act('Where am I?', 'Position & scale', () => sheet('position'));
      subtitle('On the record');
      act('Binary orbits', 'Orbit scale', () => openPlace('orbits'));
      act('Sound tour', 'Three steps', () => openPlace('tour'));
      act('What did I hear?', 'History', () => openPlace('trace'));
      act('Return to the record', 'Listen', () => openPlace('cover'));
    } else if (kind === 'layers') {
      type('dialogTitle', 'Layers');
      act('Starlight', '3D illustration', () => chooseLayer('light'), !plane() && layer === 'light');
      textNote(
        'Watch light filter through dust. The stars and arms are artwork. Named landmarks use estimated positions.',
      );
      act(
        'White dwarf pairs',
        '3D number model',
        () => chooseLayer('binary'),
        !plane() && layer === 'binary',
      );
      textNote(
        '49,152 points sample a model disk and bulge. Only the three named pairs have their own sound layers. Grid lines are 5 kpc apart.',
      );
      act('Overhead chart', '2D · Low power', () => chooseLayer('flat'), !!plane());
      textNote(
        chart?.simple
          ? 'Only named positions and an outline are available here.'
          : 'The same model viewed from Galactic north. Height collapses onto the disk. No 3D graphics are needed.',
      );
      if (flatReason) textNote(flatReason);
      subtitle('Sound');
      act('Foreground spectrum', 'Explore frequencies', () => sheet('spectrum'));
      act('Map notes', 'Sources & data ↗', io.notes);
    } else if (kind === 'spectrum') {
      type('dialogTitle', 'Foreground spectrum');
      showSpectrum(box, here() ? place : null);
      subtitle('What this shows');
      textNote(
        'This is the annual mean of a simulated LISA channel power model, averaged over A and E. The total area here is one. The shaded fraction is the share below your cursor.',
      );
      textNote(
        'We use the four-year fit from Digman and Cornish (2022). The M3 mapping turns these wave frequencies into the background for H1, F1 and F2. Moving the cursor has no effect on playback.',
      );
      act('How we model it', 'Sleeve notes ↗', io.foreground);
      act('Back to Layers', 'Views & sound', () => sheet('layers'));
    } else if (kind === 'position') {
      type('dialogTitle', 'Where am I?');
      textNote('Looking down from Galactic north. Rings lie 5, 10 and 15 kpc from the center.');
      positionDiagram(box, camera, w, h, !!plane(), here());
      const axis = plane()
        ? ''
        : Math.abs(Math.cos(camera.alt)) < 0.0001
          ? ' The blue circle is directly ' + (camera.alt > 0 ? 'above' : 'below') + ' the focus.'
          : ' The blue circle marks the camera. A line connects it to the focus.';
      textNote(
        'Gold marks the Sun' +
          (here() ? ' and the line to the selected pair' : '') +
          '. The cross marks the center of your view.' +
          axis,
      );
      textNote(
        'This diagram flattens height (z). Positions can overlap. The x axis points from the Sun toward the center. The y axis points toward Galactic longitude 90°.',
      );
      textNote(
        'Your scale bar spans ' +
          el('scaleText').textContent +
          (plane() ? ' in the plane.' : ' at the focus. Objects nearer to the camera look larger.'),
      );
      if (here() || place === 'sun') act('Recenter', labelPosition(), () => goTo(place));
      if (place !== 'sun') act('Find the Sun', 'Three pairs', (keyboard) => goTo('sun', keyboard));
      act('The Milky Way', 'Reset the view', () => goTo('home'));
      act('Map notes', 'Sources & data ↗', io.notes);
    } else if (kind === 'distance') {
      const s = here();
      type('dialogTitle', s.source);
      textNote(
        'We know where to look. Distance is harder to measure. Compare two estimates along the same line of sight.',
      );
      const change = (m) => {
        displayed[place] = sources[m][place];
        headings();
        refreshLandmarks();
        say(s.source + ' distance changed. The mix is unchanged.');
      };
      const axis = Math.ceil(Math.max(...[s.parallax, s.stellar].map(([d, e]) => d + e)) / 500) * 500;
      const key = document.createElement('p');
      key.className = 'chartLegend';
      key.textContent = 'Gaia + prior above · Stellar model below';
      const plot = document.createElement('div');
      plot.className = 'compareDistances';
      plot.setAttribute('aria-hidden', 'true');
      for (const [i, [d, e]] of [s.parallax, s.stellar].entries()) {
        const r = document.createElement('span');
        r.className = 'compareBar' + (i ? ' secondBar' : '');
        r.style.width = (200 * e) / axis + '%';
        r.style.left = (100 * (d - e)) / axis + '%';
        plot.append(r);
      }
      const marks = document.createElement('div');
      marks.className = 'chartTicks';
      marks.innerHTML = '<span>Sun · 0</span><span>' + number(axis) + ' pc</span>';
      box.append(key, plot, marks);
      const fmt = ([d, e]) => number(d) + ' ± ' + number(e) + ' pc';
      act('Gaia + prior', fmt(s.parallax), () => change('parallax'), s.method === 'parallax');
      textNote(
        'Kupfer et al. (2024) combine parallax with an assumed distance distribution.' +
          (place !== 1 ? ' That assumption dominates this estimate.' : ''),
      );
      act('Stellar model', fmt(s.stellar), () => change('stellar'), s.method === 'stellar');
      textNote(
        s.reference +
          ' use ' +
          (place === 1 ? 'brightness' : 'a spectrum') +
          ' and a model of the stars. Model errors can be larger than the quoted range.',
      );
      readingPower(box, s, stars[place]);
      subtitle('On the map');
      textNote(
        'The capped line spans the quoted ± values. Its apparent length depends on the view. Changing estimates keeps the camera and sound fixed. One parsec (pc) is about 3.26 light-years.',
      );
      textNote(
        'Galactic longitude ' +
          s.l.toFixed(4) +
          '° · latitude ' +
          (s.b > 0 ? '+' : '') +
          s.b.toFixed(4) +
          '°. Map coordinates (x, y, z) in kpc are (' +
          s.xyz.map((x) => x.toFixed(3)).join(', ') +
          ').',
      );
      act('Map notes', 'Sources & data ↗', io.notes);
      act('Foreground spectrum', 'Compare frequency', () => sheet('spectrum'));
    } else {
      type('dialogTitle', 'Reading the map');
      textNote(
        'Find the Sun, choose a pair of white dwarfs and enter its orbit. Turn on Solo to isolate its layer in a four-layer mix. Play starts the sound.',
      );
      subtitle('Move around');
      textNote(
        plane()
          ? 'Drag or use arrow keys to pan the overhead chart.'
          : 'Drag or use arrow keys to turn. Add Shift to pan, or drag with two fingers.',
      );
      textNote(
        'Pinch, scroll or use + and − to zoom. Home resets the view. Enter opens Places when the map has focus. Dragging ends a flight.',
      );
      textNote(
        'The arrow beside the title goes back one stop. The crosshair beside Reset brings your selected place back. Choose the scale bar to see your position from above.',
      );
      subtitle('Reading distance');
      textNote(
        'A kiloparsec (kpc) is about 3,260 light-years. The scale bar measures distance ' +
          (plane() ? 'in the plane.' : 'at the camera focus. Nearby objects look larger.'),
      );
      textNote(
        'An orbit opens at a new scale. A point on this map could contain the whole orbit many times over. Looking around never changes the sound.',
      );
      if (camera) {
        subtitle('Current view');
        const shown = (p) => p.map((x) => x.toFixed(2)).join(', ');
        textNote(
          'Map center (x, y, z) in kpc: (' +
            shown(camera.target) +
            ').' +
            (plane()
              ? ' Galactic north is above the plane.'
              : ' Camera position: (' + shown(view(camera, w, h).eye) + ').'),
        );
      }
      act('Map notes', 'Sources & data ↗', io.notes);
      act('Where am I?', 'Position & scale', () => sheet('position'));
      act('Sound tour', 'Three steps ↗', () => io.route('tour'));
    }
    if (!panel.open) panel.showModal();
    box.scrollTop = 0;
  }
  el('sheetClose').onclick = () => panel.close();
  panel.addEventListener('click', (e) => {
    if (e.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      panel.close();
  });
  el('places').onclick = () => sheet('places');
  el('layers').onclick = () => sheet('layers');
  el('mapHelp').onclick = () => sheet('help');
  el('gMore').onclick = () => sheet('distance');
  el('focusMode').onclick = () => {
    stopMoving();
    focusToggle(!focus);
  };
  el('focusDetails').onclick = () => {
    focusToggle(false);
    el('gNext').focus({ preventScroll: true });
  };
  el('stepBack').onclick = back;
  el('measure').onclick = () => sheet('position');
  el('gNext').onclick = (e) => {
    if (here()) io.orbit(place, !!plane());
    else goTo('sun', e.detail === 0);
  };
  el('gSolo').onclick = () => {
    if (here()) io.solo(place);
  };
  el('gReset').onclick = () => goTo('home');
  el('gRecenter').onclick = () => {
    goTo(place);
    surface.focus({ preventScroll: true });
  };
  const factor = (f) => {
    if (camera) {
      stopMoving();
      userCamera();
      camera = zoom(camera, f);
      motion();
    }
  };
  el('gPlus').onclick = () => factor(0.72);
  el('gMinus').onclick = () => factor(1 / 0.72);
  for (const [i, s] of stars.entries()) {
    const b = document.createElement('button');
    b.textContent = short(s);
    b.setAttribute('aria-label', 'Locate ' + s.source);
    b.dataset.pair = i;
    b.onclick = (e) => goTo(i, e.detail === 0);
    el('targets').append(b);
  }
  document.addEventListener(
    'keydown',
    (event) => {
      if (!active || event.isComposing || event.key !== 'Escape') return;
      if (panel.open) panel.close();
      else if (tour || fly) {
        const fromTrip = !!tour;
        stopMoving();
        if (fromTrip) surface.focus({ preventScroll: true });
      } else if (focus) focusToggle(false);
      else return; // Preserve the record's Escape-to-stop shortcut.
      event.preventDefault();
      request();
    },
    true,
  );
  function lightTime(i) {
    const s = displayed[i];
    const years = (pc) => number(Math.round((pc * parsecLy) / 100) * 100);
    const how = s.method === 'stellar' ? 'stellar model' : 'Gaia + prior';
    return years(s.d) + ' ± ' + years(s.sigma) + ' years (' + how + ')';
  }
  return { setVisible, readMix, lightTime, showFrequencies: () => sheet('spectrum') };
}
