import { stars } from './data.mjs';
import { directions, lesson } from './inputs.mjs';
import { layered, effective } from './catalog.mjs';
import { makeOrbit } from './orbit.mjs';
import { receipt } from './history.mjs';
const $ = (id) => document.getElementById(id);
const steps = [
  [
    'A1',
    'One binary',
    'A white dwarf is the dense core a star leaves behind. Imagine two of them in orbit. Speed up a model of their gravitational waves and you get one steady tone.',
    '一对双星',
    '白矮星是恒星演化末期留下的致密星核。想象两颗白矮星互相绕转。把模型里的引力波加快，就能听到一个稳定的音。',
  ],
  [
    'A2',
    'Two close tones',
    'Listen for a dip near 6 seconds. A second pair adds a tone so close to the first that the waves take turns reinforcing and canceling.',
    '两对近频双星',
    '第二对双星带来的音高只差一点。两列波交替增强、抵消。留意接近第 6 秒时，声音会变弱。',
  ],
  [
    'M3',
    'A crowded galaxy',
    'Now listen for a continuous texture. Many faint signals overlap in frequency, making individual pairs hard to resolve. This is a separate statistical simulation.',
    '银河系前景',
    '许多微弱信号挤在相近的频率上，很难逐一分开。这里换成独立的统计模拟，表现它们叠在一起的效果。',
  ],
];
export function explore(player, navigate, getView) {
  let pane = 'galaxy',
    index = 0,
    zh = false,
    lastReceipt = 0;
// Keep the RC6 player and its one mix authoritative for every view.
let showSpectrumOnEntry = false;
let space,
  spaceAttempt = 0,
  spaceBusy = false,
  spaceTarget = null;
const io = {
  action(i) {
    index = i;
    inspect();
    return { label: $('isolate').textContent, explanation: $('connection').textContent };
  },
  solo(i) {
    index = i;
    $('isolate').click();
  },
  orbit(i, still) {
    if (still && $('flat').getAttribute('aria-pressed') !== 'true') $('flat').click();
    index = i;
    route('orbits');
  },
  route(id) {
    route(id);
  },
  notes() {
    navigate('notes');
    const notes = $('atlasNotes');
    notes.open = true;
    notes.querySelector('summary').focus({ preventScroll: true });
    notes.scrollIntoView({ block: 'start' });
  },
  cover() {
    navigate('listen');
  },
  foreground() {
    navigate('notes');
    const section = $('foregroundNotes');
    section.open = true;
    section.querySelector('summary').focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  },
  playing: () => player.status === 'playing',
};
function showSpace() {
  if (space) {
    const pending = spaceTarget;
    spaceTarget = null;
    space.setVisible(true, pending);
    space.readMix();
    if (showSpectrumOnEntry) {
      showSpectrumOnEntry = false;
      space.showFrequencies();
    }
    return;
  }
  if (spaceBusy || spaceAttempt) return;
  mountSpace();
}
async function mountSpace() {
  if (spaceBusy) return;
  spaceBusy = true;
  $('spaceRetry').hidden = true;
  $('spaceMessage').textContent = 'Opening the galaxy…';
  const key = '?visit=' + ++spaceAttempt;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = './galaxy.css' + key;
  let timer;
  try {
    const appearance = new Promise((resolve, reject) => {
      css.onload = resolve;
      css.onerror = reject;
      document.head.append(css);
    });
    const [library] = await Promise.race([
      Promise.all([import('./galaxy.mjs' + key), appearance]),
      new Promise((_, reject) => {
        timer = setTimeout(reject, 10000);
      }),
    ]);
    space = library.enter($('atlas'), io);
    $('spaceBoot').hidden = true;
    $('atlas').hidden = false;
    if (getView() === 'explore' && pane === 'galaxy') showSpace();
  } catch {
    $('atlas').sleeve?.cleanup();
    css.remove();
    $('spaceMessage').textContent =
      'The map could not open. You can retry or explore the orbits directly.';
    $('spaceRetry').hidden = false;
  } finally {
    clearTimeout(timer);
    spaceBusy = false;
  }
}
$('spaceRetry').onclick = mountSpace;
$('spaceSkip').onclick = () => route('orbits');
$('backGalaxy').onclick = () => {
  spaceTarget = index;
  route('galaxy');
};
$('atlasReturn').onclick = () => route('galaxy');
$('spectrumReturn').onclick = () => {
  showSpectrumOnEntry = true;
  route('galaxy');
};

// Preserve the same masses and period used by the record. We change
// scenes at a named binary. Travel times use c in vacuum, not audio time.
function showScale(s) {
  const a = Math.cbrt(
    1.3271244e11 * (s.masses_solar[0] + s.masses_solar[1]) * (s.period_s / (2 * Math.PI)) ** 2,
  );
  const km = (Math.round(a / 1000) * 1000).toLocaleString('en-US');
  $('orbitWaypoint').firstElementChild.textContent = s.source;
  $('orbitWaypoint').lastElementChild.textContent = '≈ ' + km + ' km apart';
  const time = space?.lightTime(index);
  let text =
    'Light takes about ' +
    (a / 299792.458).toFixed(2) +
    ' seconds to cross the ' +
    km +
    ' km between centers.';
  if (time) text += ' To reach us, it takes about ' + time + '.';
  $('orbitScale').textContent = text;
}

// A silent, one-orbit inspection while playback is stopped. No second
// transport. A real Play or seek always takes authority immediately.
let phase = null,
  previewFrame = 0,
  phaseSubject = null,
  startTime = 0;
let phasePosition = null,
  phaseTrack = '',
  lastTrace = 0;
const getTime = () => (phase === null ? player.position : (phase * stars[index].period_s) / 48);
getTime.preview = () => phase;
const isStill = () => $('flat').getAttribute('aria-pressed') === 'true';
function stopTrace(clear) {
  cancelAnimationFrame(previewFrame);
  previewFrame = 0;
  if (clear) phase = null;
}
function traceLabels() {
  const t = $('phaseScrub');
  const aligned = ((player.position * 48) / stars[index].period_s) % 1;
  const pct = Math.round((phase ?? aligned) * 1000);
  if (t.valueAsNumber !== pct) t.value = pct;
  t.setAttribute('aria-valuetext', (pct / 10).toFixed(1) + ' percent of one orbit');
  t.style.setProperty('--value', pct / 10 + '%');
  $('demoProgress').textContent = Math.round(pct / 10) + '%';
  $('demoPlay').textContent = previewFrame
    ? 'Pause'
    : phase === 1
      ? 'Watch again'
      : phase
        ? 'Continue'
        : 'Watch one orbit';
  $('demoPlay').hidden = isStill();
  $('demoReset').disabled = phase === null;
  $('demoPlay').title = 'A single illustrated orbit with sound off';
  $('demoReset').textContent = 'Reset';
  $('demoReset').setAttribute('aria-label', 'Reset silent orbit preview');
  const live = player.status === 'playing' || player.status === 'loading';
  $('orbitPractice').hidden = live;
  $('previewCaption').hidden = live;
  $('previewCaption').textContent =
    (isStill() ? 'Drag to trace one orbit. ' : '') +
    (phase === null
      ? player.position
        ? 'At player position'
        : 'Silent preview'
      : 'Silent preview · player unchanged') +
    ($('pulse').hidden ? ' · Circular model' : ' · Two pulses per orbit');
}
function updateTrace(visible) {
  const changed =
    phaseSubject !== index || phaseTrack !== player.mix.id || player.position !== phasePosition;
  if (!visible || changed || player.status === 'playing' || player.status === 'loading') stopTrace(true);
  if (!visible) return;
  phaseSubject = index;
  phaseTrack = player.mix.id;
  phasePosition = player.position;
  traceLabels();
}
function traceFrame(now) {
  if (document.hidden || getView() !== 'explore' || pane !== 'orbits' || isStill() || player.active) {
    stopTrace(true);
    traceLabels();
    return;
  }
  phase = Math.max(0, Math.min(1, (now - startTime) / ((1000 * stars[index].period_s) / 48)));
  previewFrame = phase >= 1 ? 0 : requestAnimationFrame(traceFrame);
  if (now - lastTrace >= 1000 / 30 - 1 || !previewFrame) {
    lastTrace = now;
    traceLabels();
    scene.refresh(true, index);
  }
}
$('demoPlay').onclick = () => {
  if (previewFrame) stopTrace(false);
  else {
    if (isStill() || player.active) return;
    if (!phase || phase >= 1) phase = 0;
    startTime = performance.now() - phase * ((1000 * stars[index].period_s) / 48);
    previewFrame = requestAnimationFrame(traceFrame);
  }
  traceLabels();
};
$('phaseScrub').oninput = (e) => {
  if (player.active) return;
  stopTrace(false);
  phase = e.target.valueAsNumber / 1000;
  traceLabels();
  scene.refresh(true, index);
};
$('demoReset').onclick = () => {
  stopTrace(true);
  traceLabels();
  scene.refresh(true, index);
  $('phaseScrub').focus({ preventScroll: true });
};
const pauseVisual = () => {
  if (pane === 'orbits' && getView() === 'explore') {
    stopTrace(false);
    traceLabels();
    scene.refresh(true, index);
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseVisual();
});
new MutationObserver(pauseVisual).observe($('flat'), {
  attributes: true,
  attributeFilter: ['aria-pressed'],
});

  getTime.playing = () => player.status === 'playing';
  const scene = makeOrbit(getTime, (component) => {
    $('pointSolo').hidden = component < 0;
  });
  const updateHistory = receipt(player);
  const pins = [];
  const systemButtons = stars.map((s, i) => {
    const b = document.createElement('button');
    b.textContent = s.source.split(' ')[1];
    b.className = 'outline';
    b.onclick = () => {
      index = i;
      spaceTarget = i;
      render();
    };
    $('systems').append(b);
    const pin = document.createElement('button');
    const pos = directions[s.source];
    pin.innerHTML = '<span>' + b.textContent + '</span>';
    pin.setAttribute(
      'aria-label',
      s.source + ' · Galactic longitude ' + pos.l_deg + '°, latitude ' + pos.b_deg + '°'
    );
    pin.style.left = (100 * pos.l_deg) / 360 + '%';
    pin.style.top = (100 * (90 - pos.b_deg)) / 180 + '%';
    pin.onclick = b.onclick;
    pins.push(pin);
    $('directions').append(pin);
    const row = $('parameters').insertRow();
    for (const v of [
      b.textContent,
      s.period_s,
      s.masses_solar.map((x) => x.toFixed(3)).join(' + '),
      s.fGW_mHz.toFixed(5),
    ])
      row.insertCell().textContent = v;
    return b;
  });
  $('pointSolo').onclick = () => $('isolate').click();
  function inspect() {
    const m = player.mix,
      s = stars[index],
      layer = index + 1;
    const live = layered(m.id),
      included = ['V1', 'V0'].includes(m.id) || live;
    $('pulse').hidden = !live && m.id !== 'V1';
    $('pulseScale').textContent = 'One illustrated orbit · ' + (s.period_s / 48).toFixed(2) + ' seconds';
    const solo = live && m.solo === 1 << layer && effective(m, layer) > 0;
    $('system').textContent = s.source;
    showScale(s);
    const direction = directions[s.source];
    $('coordinates').textContent =
      s.source +
      ' · l = ' +
      direction.l_deg.toFixed(4) +
      '° · b = ' +
      (direction.b_deg > 0 ? '+' : '') +
      direction.b_deg.toFixed(4) +
      '°';
    $('systemStory').textContent =
      'Two stellar remnants orbit a shared center of mass. The heavier star traces the smaller circle.';
    systemButtons.forEach((b, i) => b.setAttribute('aria-pressed', i === index));
    pins.forEach((b, i) => b.setAttribute('aria-pressed', i === index));
    $('orbitStats').replaceChildren();
    for (const [title, v] of [
      ['Orbital period', s.period_s.toFixed(2) + ' s'],
      ['Predicted wave', s.fGW_mHz.toFixed(4) + ' mHz'],
      [included ? 'Pitch setting' : 'H1 pitch setting', s.center_Hz.toFixed(1) + ' Hz'],
      m.id === 'V0'
        ? ['Added pulse', 'Off']
        : [included ? 'Pulse interval' : 'H1 pulse interval', s.pulse_period_s.toFixed(2) + ' s'],
    ]) {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd');
      dt.textContent = title;
      dd.textContent = v;
      $('orbitStats').append(dt, dd);
    }
    $('connection').textContent = !included
      ? 'This example is separate from ' + m.id + '. Switch to H1 to isolate the pair.'
      : m.id === 'V0'
        ? 'V0 uses five frequency bands for this pair. Choose V1 to hear the added pulse.'
        : live && !effective(m, layer)
          ? 'This layer is silent in your mix.'
          : m.id +
            ' uses two pulses per illustrated orbit. The pulse follows the predicted wave frequency, sped up 48 times.';
    $('isolate').textContent = live
      ? solo
        ? 'Clear solo'
        : !m.faders[layer]
          ? 'Raise this fader in Create'
          : 'Solo ' + s.source
      : 'Load four-layer mix';
    $('pointSolo').textContent = $('isolate').textContent + ' ↗';
  }
  $('isolate').onclick = () => {
    const m = player.mix,
      i = index + 1;
    if (!layered(m.id)) {
      player.replace({ ...m, id: 'H1' });
      return;
    }
    if (!m.faders[i]) {
      navigate('create');
      $('fader' + i).focus();
      return;
    }
    m.solo = m.solo === 1 << i && effective(m, i) > 0 ? 0 : 1 << i;
    m.muted &= ~(1 << i);
    player.adjust();
  };
  const route = (id) => {
    pane = id;
    navigate('explore');
  };
  for (const b of document.querySelectorAll('[data-pane]'))
    b.onclick = () => {
      if (b.dataset.pane === 'galaxy' && pane === 'orbits') spaceTarget = index;
      route(b.dataset.pane);
    };
  $('what').onclick = () => route('trace');
  $('chinese').onclick = () => {
    zh = true;
    route('tour');
  };
  $('language').onclick = () => {
    zh = !zh;
    render();
  };
  for (const [i, row] of steps.entries()) {
    const panel = document.createElement('article');
    panel.innerHTML =
      '<span class="micro">0' +
      (i + 1) +
      ' &nbsp; / &nbsp; ' +
      row[0] +
      '</span><h3></h3><p></p><div class="stepActions"><button class="outline"></button></div>';
    panel.querySelector('button').onclick = () => {
      if (player.mix.id === row[0] && player.active) player.pause();
      else {
        player.replace({ ...player.mix, id: row[0] });
        player.play();
      }
    };
    if (row[0] === 'A2') {
      const jump = document.createElement('button');
      jump.id = 'followBeat';
      jump.className = 'link';
      jump.setAttribute('aria-controls', 'beatDiagram');
      jump.onclick = () => {
        $('beatTitle').focus({ preventScroll: true });
        $('beatDiagram').scrollIntoView({ block: 'start' });
      };
      panel.querySelector('.stepActions').append(jump);
    }
    document.querySelector('.steps').append(panel);
  }
  const env = [],
    pixelsPerSecond = 800 / 16;
  const beat = lesson.beat_s,
    dip = beat / 2;
  for (let i = 0; i <= 800; i++) {
    const v = Math.abs(Math.cos((Math.PI * lesson.delta_Hz * i) / pixelsPerSecond));
    env.push((i ? 'L' : 'M') + i + ' ' + (95 - 90 * v).toFixed(2));
  }
  $('beatWave').setAttribute('d', env.join(' '));
  $('beatMark').setAttribute('d', [dip, beat].map((t) => 'M' + t * pixelsPerSecond + ' 0V100').join(' '));
  $('minimum').style.left = (100 * dip) / 16 + '%';
  $('maximum').style.left = (100 * beat) / 16 + '%';
  function tour() {
    $('tour').lang = zh ? 'zh-Hans' : 'en';
    $('language').textContent = zh ? 'English' : '中文';
    $('mapGuide').querySelector('summary').textContent = zh ? '走进银河系' : 'Explore the galaxy';
    $('mapGuide').querySelector('[lang=en]').hidden = zh;
    $('mapGuide').querySelector('[lang=zh-Hans]').hidden = !zh;
    $('visitGalaxy').textContent = zh ? '进入银河系 ↗' : 'Enter galaxy ↗';
    $('visitGalaxy').onclick = () => route('galaxy');
    $('language').lang = zh ? 'en' : 'zh-Hans';
    $('script').append(zh ? $('scriptEn') : $('scriptZh'));
    $('tourTitle').textContent = zh ? '从一对双星到整个银河系' : 'From a pair to a galaxy';
    $('tourHelp').textContent = zh
      ? '每段 16 秒，点击才从头播放。可随时按底栏方块停止。均为模拟声音。'
      : 'Each simulation plays for 16 seconds from the beginning. Press the square to stop at any time.';
    document.querySelectorAll('.steps article').forEach((el, i) => {
      const row = steps[i],
        on = row[0] === player.mix.id && player.active;
      el.querySelector('h3').textContent = row[zh ? 3 : 1];
      el.querySelector('p').textContent = row[zh ? 4 : 2];
      const loading = on && player.status === 'loading';
      el.querySelector('button').textContent =
        (loading ? (zh ? '取消' : 'Cancel') : zh ? (on ? '暂停' : '播放') : on ? 'Pause' : 'Play') +
        ' ' +
        row[0];
      el.classList.toggle('current', row[0] === player.mix.id);
    });
    $('beatTitle').textContent = zh ? '两个音怎样形成拍频' : 'When two tones meet';
    $('followBeat').textContent = zh ? '看拍频图 ↓' : 'See the beat ↓';
    $('minimum').textContent = dip.toFixed(2) + (zh ? ' 秒 · 谷' : ' s · dip');
    $('maximum').textContent = beat.toFixed(2) + (zh ? ' 秒 · 峰' : ' s · peak');
    const delta = lesson.delta_Hz.toFixed(7),
      speed = lesson.scale.toLocaleString('en-US'),
      period = beat.toFixed(3);
    $('beatText').textContent = zh
      ? '图中是 A2 的相对振幅包络，未计淡入淡出。两列波相差 1 微赫兹，统一加快 ' +
        speed +
        ' 倍后相差 ' +
        delta +
        ' 赫兹。相邻峰间隔约 ' +
        period +
        ' 秒。单独听 A1 就没有这个拍频。仅凭耳听无法确认引力波。'
      : 'The curve traces the relative amplitude of A2 before fades. A 1 μHz gap becomes ' +
        delta +
        ' Hz after speeding both tones up ' +
        speed +
        ' times. Peaks are about ' +
        period +
        ' seconds apart. A1 alone has no such beat. Hearing a pattern cannot establish a detection.';
    $('readAloud').textContent = zh ? '一分钟讲解稿 · 中英双语' : 'One-minute guide · English and 中文';
  }
  function tick() {
    if (getView() !== 'explore') return;
    if (pane === 'tour') {
      const x = pixelsPerSecond * player.position;
      $('beatCursor').style.display = player.mix.id === 'A2' ? '' : 'none';
      if (player.mix.id === 'A2') $('beatCursor').setAttribute('d', 'M' + x + ' 0V100');
    }
    if (pane === 'trace' && performance.now() - lastReceipt > 500) {
      lastReceipt = performance.now();
      updateHistory();
    }
  }
  function render() {
    const visible = getView() === 'explore';
    const inGalaxy = visible && pane === 'galaxy';
    $('explore').classList.toggle('inGalaxy', inGalaxy);
    if (!inGalaxy) space?.setVisible(false);
    updateTrace(visible && pane === 'orbits');
    scene.refresh(visible && pane === 'orbits', index);
    if (!visible) return;
    for (const b of document.querySelectorAll('[data-pane]')) {
      const active = pane === b.dataset.pane;
      b.setAttribute('aria-pressed', active);
      $(b.dataset.pane).hidden = !active;
    }
    if (inGalaxy) showSpace();
    if (pane === 'orbits') {inspect();traceLabels();}
    if (pane === 'tour') tour();
    if (pane === 'trace') updateHistory();
    tick();
  }
  return { render, tick, route };
}
