import { stars } from './data.mjs';
const tau = 2 * Math.PI;
export function orbit(star, t) {
  const [a, b] = star.masses_solar;
  const theta = (tau * 48 * t) / star.period_s + star.phase_rad / 2;
  return [-b / (a + b), a / (a + b)].map((r) => [r * Math.cos(theta), r * Math.sin(theta), 0]);
}
export const modulation = (s, t) => 1 + s.depth * Math.cos(tau * s.rate_Hz * t + s.phase_rad);
export function projection([x, y, z], az, tilt, flat) {
  if (flat) return [x, y, 1, 0];
  const Y = y * Math.cos(tilt) - z * Math.sin(tilt),
    Z = z * Math.cos(tilt) + y * Math.sin(tilt);
  const depth = 3.6 / (3.6 - Z);
  return [
    (x * Math.cos(az) - Y * Math.sin(az)) * depth,
    (x * Math.sin(az) + Y * Math.cos(az)) * depth,
    depth,
    Z,
  ];
}
function glow(ctx, x, y, r, stops) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([p, c]) => gradient.addColorStop(p, c));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}
// A procedural painted backdrop. No data points and no geographic projection.
function dust(width, height, flat) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#080b10';
  ctx.fillRect(0, 0, width, height);
  if (flat) return c;
  let seed = 74031;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(tau * random());
  const span = Math.hypot(width, height);
  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate(-0.46);
  ctx.globalCompositeOperation = 'lighter';
  const clusters = [];
  for (let i = 0; i < 115; i++) {
    const x = (random() - 0.5) * span,
      y = normal() * 0.085 * height + Math.sin(x * 0.01) * height * 0.018;
    const r = height * (0.012 + random() * 0.14);
    clusters.push([x, y, r]);
    glow(ctx, x, y, r * 2, [
      [0, i % 7 ? '#99552826' : '#6493b31c'],
      [1, '#52240900'],
    ]);
  }
  for (let i = 0; i < 38000; i++) {
    const [a, b, r] = clusters[i % clusters.length];
    const x = a + normal() * r,
      y = b + normal() * r * 0.75;
    const d = Math.abs(y / height + 0.025 * Math.sin(x * 0.014) + 0.018 * Math.sin(x * 0.032));
    ctx.globalAlpha = (1 - Math.exp(-d * 45)) * (0.06 + 0.7 * random() ** 3);
    ctx.fillStyle = i % 4 ? '#e9bb89' : '#b8d4eb';
    const size = 0.35 + random() ** 5 * 1.55;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
  for (let i = 0; i < 1200; i++) {
    const x = random() * width,
      y = random() * height;
    const r = 0.2 + random() ** 12 * 1.5;
    ctx.globalAlpha = 0.28 + random() * 0.6;
    ctx.fillStyle = '#d6e0ec';
    ctx.fillRect(x, y, r, r);
    if (r > 1.54)
      glow(ctx, x, y, r * 5, [
        [0, '#fff3ceaf'],
        [1, '#d7882a00'],
      ]);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#090b1090';
  ctx.fillRect(0, 0, width, height);
  return c;
}
const $ = (id) => document.getElementById(id);
export function makeOrbit(getTime, onSelect) {
  const canvas = $('space'),
    ctx = (()=>{try {return canvas.getContext('2d')}catch {return null}})();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let flat = reduced.matches,
    index = 0,
    selected = -1,
    az = -0.38,
    tilt = 0.94,
    zoom = 1;
  let bg,
    dpr,
    points = [],
    active = false,
    raf = 0,
    lastDraw = -1,
    drag,
    curveFor = -1;
  function pulse(s, t) {
    if (curveFor !== index) {
      const points = [];
      for (let x = 0; x <= 300; x++) {
        const value = modulation(s, ((x / 300) * s.period_s) / 48);
        points.push((x ? 'L' : 'M') + x + ' ' + (23 - (value - 1) * 36).toFixed(3));
      }
      $('pulseShape').setAttribute('d', points.join(' '));
      curveFor = index;
    }
    const x = 300 * (getTime.preview?.() ?? (((t * 48) / s.period_s) % 1));
    $('pulseCursor').setAttribute('d', 'M' + x + ' 0V46');
    const level = '×' + modulation(s, t).toFixed(2);
    if ($('pulseLevel').textContent !== level) $('pulseLevel').textContent = level;
  }
// Independent of the canvas allocation. Use the existing orbit() and
// pulse() calculations and keep the same silent phase control.
let vectorView;
function drawOutline() {
  flat = true;
  if (!vectorView) {
    const container = canvas.parentElement;
    canvas.style.visibility = 'hidden';
    canvas.inert = true;
    const view = document.createElement('div');
    view.id = 'lineOrbit';
    const rail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    rail.setAttribute('aria-hidden', 'true');
    view.append(rail);
    const components = [0, 1].map((i) => {
      const dot = document.createElement('button');
      dot.textContent = 'm' + (i + 1);
      dot.onclick = () => select(selected === i ? -1 : i);
      const track = document.createElementNS(rail.namespaceURI, 'circle');
      rail.append(track);
      view.append(dot);
      return { dot, track };
    });
    container.insertBefore(view, container.querySelector('.legend'));
    container.parentElement.querySelector('.camera').hidden = true;
    vectorView = { components, rail };
  }
  if ($('flat').getAttribute('aria-pressed') !== 'true') $('flat').setAttribute('aria-pressed', 'true');
  $('cameraHelp').textContent =
    'Select a component to see its mass. This simplified diagram holds still during playback.';
  $('orbitMode').textContent = '2D · Diagram';
  const t = getTime(),
    s = stars[index],
    positions = orbit(s, t);
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const q = Math.min(w * 0.35, h * 0.31) / Math.max(...positions.map(([x, y]) => Math.hypot(x, y)));
  $('orbitTime').textContent = t.toFixed(1) + ' s';
  pulse(s, t);
  vectorView.rail.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  for (const [i, [x, y]] of positions.entries()) {
    const { dot, track } = vectorView.components[i];
    dot.style.left = w / 2 + x * q + 'px';
    dot.style.top = h / 2 + y * q + 'px';
    dot.setAttribute(
      'aria-label',
      'Component ' + (i + 1) + ', ' + s.masses_solar[i].toFixed(3) + ' solar masses',
    );
    dot.setAttribute('aria-pressed', String(i === selected));
    track.setAttribute('cx', w / 2);
    track.setAttribute('cy', h / 2);
    track.setAttribute('r', Math.hypot(x, y) * q);
  }
}

  function paint() {
    if (!active || document.hidden) return;
    if (!ctx || ctx.isContextLost?.() || vectorView) return drawOutline();
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!bg || canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      bg = dust(canvas.width, canvas.height, flat);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = stars[index],
      m = s.masses_solar,
      max = Math.max(...m) / (m[0] + m[1]);
    const scale = (Math.min(w * 0.415, h * 0.36) * zoom) / max;
    const project = (point) => {
      const [x, y, k, z] = projection(point, az, tilt, flat);
      return [w / 2 + scale * x, h / 2 + scale * y, k, z];
    };
    const t = getTime();
    pulse(s, t);
    const coords = orbit(s, t);
    const path = (r, color) => {
      ctx.beginPath();
      for (let i = 0; i <= 192; i++) {
        const theta = (tau * i) / 192;
        const [x, y] = project([r * Math.cos(theta), r * Math.sin(theta), 0]);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    path(max, '#eba958ac');
    path(1 - max, '#fff1cdcf');
    for (let j = 0; j < 72; j++) {
      const a = (j * tau) / 72;
      const [x, y] = project([max * Math.cos(a), max * Math.sin(a), 0]);
      ctx.fillStyle = '#f3c68d';
      ctx.fillRect(x - 1, y - 1, 1.6, 1.6);
    }
    points = coords.map(project);
    ctx.strokeStyle = '#f7cf9475';
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#eadab5b0';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 6, h / 2);
    ctx.lineTo(w / 2 + 6, h / 2);
    ctx.moveTo(w / 2, h / 2 - 6);
    ctx.lineTo(w / 2, h / 2 + 6);
    ctx.stroke();
    for (const i of [0, 1].sort((a, b) => points[a][3] - points[b][3])) {
      const [x, y, k] = points[i],
        r = Math.max(7, Math.min(w, h) * 0.028) * k * zoom;
      const warm = i === 1;
      if (!flat) {
        ctx.globalCompositeOperation = 'lighter';
        glow(ctx, x, y, r * 7, [
          [0, warm ? '#fdab53ef' : '#82b9ffef'],
          [0.16, warm ? '#da87377e' : '#7ab4fe81'],
          [0.42, warm ? '#c4742e24' : '#689aff24'],
          [1, '#03070b00'],
        ]);
        ctx.globalCompositeOperation = 'source-over';
      }
      const g = ctx.createRadialGradient(x - 0.25 * r, y - 0.25 * r, 0, x, y, r);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.63, warm ? '#fff4cb' : '#ecf8ff');
      g.addColorStop(1, warm ? '#f6b572' : '#94c8ff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, tau);
      ctx.fill();
      if (i === selected) {
        ctx.strokeStyle = '#fff6d4';
        ctx.beginPath();
        ctx.arc(x, y, r + 7, 0, tau);
        ctx.stroke();
      }
      const labelX = x + r + 29 < w ? x + r + 9 : x - r - 25;
      const labelY = y - r > 24 ? y - r - 6 : y + r + 17;
      ctx.fillStyle = '#080b10dd';
      ctx.fillRect(labelX - 3, labelY - 12, 22, 16);
      ctx.fillStyle = '#fff4d9';
      ctx.font = '13px Menlo, monospace';
      ctx.fillText('m' + (i + 1), labelX, labelY);
    }
    $('orbitTime').textContent = t.toFixed(1) + ' s';
  }
  function select(i) {
    selected = i;
    $('component').textContent =
      i < 0 ? '' : 'm' + (i + 1) + '  ·  ' + stars[index].masses_solar[i].toFixed(3) + ' solar masses';
    onSelect(i);
    paint();
  }
  function tick(now) {
    raf = 0;
    if (!active || flat || document.hidden) return;
    if (now - lastDraw >= 1000 / 30) {
      lastDraw = now;
      paint();
    }
    if (getTime.playing()) raf = requestAnimationFrame(tick);
  }
  function refresh(visible, id) {
    active = visible;
    if (index !== id) {
      index = id;
      select(-1);
    }
    cancelAnimationFrame(raf);
    raf = 0;
    if (!active) return;
    paint();
    if (!flat && !document.hidden && getTime.playing()) raf = requestAnimationFrame(tick);
  }
  function move(a, b, z) {
    az += a;
    tilt = Math.min(1.36, Math.max(-1.36, tilt + b));
    zoom = Math.max(0.65, Math.min(1.5, zoom * z));
    paint();
  }
  function switchView(b) {
    flat = b;
    bg = null;
    $('flat').setAttribute('aria-pressed', b);
    $('left').disabled = $('right').disabled = b;
    $('cameraHelp').textContent = b
      ? 'Select a star for its mass. Turn off 2D to rotate the orbit. The camera never changes the sound.'
      : 'Drag sideways or use arrow keys to turn. Select a star for its mass. The camera never changes the sound.';
    canvas.setAttribute(
      'aria-label',
      (b ? 'Still orbit.' : 'Illustrated orbit. Use arrow keys to rotate.') +
        ' Use plus and minus to zoom and Enter to select a star.'
    );
    $('orbitMode').textContent = b ? '2D · still frame' : '3D · illustration';
    refresh(active, index);
  }
  reduced.onchange = () => switchView(reduced.matches);
  $('flat').onclick = () => switchView(!flat);
  $('left').onclick = () => move(-0.3, 0, 1);
  $('right').onclick = () => move(0.3, 0, 1);
  $('in').onclick = () => move(0, 0, 1.12);
  $('out').onclick = () => move(0, 0, 1 / 1.12);
  $('center').onclick = () => {
    az = -0.38;
    tilt = 0.94;
    zoom = 1;
    select(-1);
  };
  canvas.onpointerdown = (e) => {
    drag = { x: e.clientX, y: e.clientY, a: az, t: tilt, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag || flat) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (drag.moved) move(drag.a - az + dx * 0.009, drag.t - tilt + dy * 0.009, 1);
  };
  canvas.onpointercancel = () => {
    drag = null;
  };
  canvas.onpointerup = (e) => {
    if (drag && !drag.moved) {
      const rect = canvas.getBoundingClientRect();
      const d = points.map(([x, y]) => Math.hypot(e.clientX - rect.left - x, e.clientY - rect.top - y));
      select(Math.min(...d) < 32 ? d.indexOf(Math.min(...d)) : -1);
    }
    drag = null;
  };
  canvas.onkeydown = (e) => {
    const args = {
      ArrowLeft: [-0.15, 0, 1],
      ArrowRight: [0.15, 0, 1],
      ArrowUp: [0, -0.15, 1],
      ArrowDown: [0, 0.15, 1],
      '+': [0, 0, 1.1],
      '=': [0, 0, 1.1],
      '-': [0, 0, 0.9],
    }[e.key];
    if (args) {
      e.preventDefault();
      if (!flat || args[2] !== 1) move(...args);
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      select((selected + 1) % 2);
    }
  };
  new ResizeObserver(() => paint()).observe(canvas);
  document.addEventListener('visibilitychange', () => refresh(active, index));
  switchView(flat);
  return { refresh };
}
