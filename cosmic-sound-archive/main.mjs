import {
  catalog,
  initial,
  maxMixMilliseconds,
  names,
  time,
  decode,
  encode,
  effective,
  personal,
  long,
  layered,
} from './catalog.mjs';
import { explore } from './explore.mjs';
import { Transport } from './transport.mjs';

const $ = (id) => document.getElementById(id),
  all = (selector) => document.querySelectorAll(selector);
// Keep scrolling and keyboard focus clear of the complete fixed player,
// including device insets and any multi-line notice above it.
const dock = document.querySelector('.dock');
function measureDock() {
  const h = dock.getBoundingClientRect().height + $('notice').getBoundingClientRect().height;
  document.documentElement.style.setProperty('--obstruction', Math.ceil(h) + 'px');
}
function keepClear(control) {
  if (!control?.matches('main button, main input, main select, main summary') || $('notice').hidden)
    return;
  const box = control.getBoundingClientRect();
  const edge = $('notice').getBoundingClientRect().top;
  // Keep an on-screen control and its focus ring above the new status line.
  if (
    box.height &&
    box.top >= 0 &&
    box.top < dock.getBoundingClientRect().top &&
    box.bottom + 10 > edge
  ) {
    // Reserve space first. At the end of the page a scroll made before
    // ResizeObserver runs would be clamped to the previous page height.
    measureDock();
    window.scrollBy(0, Math.ceil(box.bottom + 10 - edge));
  }
}
// A tap need not focus a button. Check it after its own handler has run.
$('content').addEventListener('click', (event) => keepClear(event.target.closest('button')));
if (window.ResizeObserver) {
  const dockObserver = new ResizeObserver(() => {
    measureDock();
    const active = document.activeElement;
    if (active?.matches(':focus-visible') && !active.matches(':active')) keepClear(active);
  });
  dockObserver.observe(dock);
  dockObserver.observe($('notice'));
}
const key = 'csa:001:v1';
const transport = new Transport(initial(), render);
let view = 'listen',
  frame = 0,
  drag = false;
const titles = {
  listen: 'Listen',
  create: 'Create',
  explore: 'Explore',
  desk: 'Desk view',
  notes: 'Sleeve notes',
};
for (const skip of all('.skip'))
  skip.onclick = (e) => {
    e.preventDefault();
    document.querySelector(skip.hash).focus();
  };
for (const img of all('img')) {
  const failed = () => {
    img.hidden = true;
    if (img.closest('.cover')) $('missingArt').hidden = false;
  };
  img.addEventListener('error', failed, { once: true });
  if (img.complete && !img.naturalWidth) failed();
}
const field = explore(transport, navigate, () => view);
const meter = (el, value) => {
  el.value = value;
  el.style.setProperty('--value', (100 * value) / el.max + '%');
};
function navigate(next) {
  if (view === 'create' && next !== view) feedback('');
  view = next;
  $('viewTitle').hidden = view === 'listen';
  $('viewTitle').textContent = titles[next] + ' · The Milky Way';
  $('content').setAttribute('aria-label', titles[next]);
  document.title =
    (view === 'listen' ? '' : titles[next] + ' · ') + 'The Milky Way · Cosmic Sound Archive';
  document.body.classList.toggle('dim', next === 'desk');
  $('minimize').setAttribute('aria-pressed', next === 'desk');
  $('minimize').textContent = next === 'desk' ? 'Show record' : 'Desk view';
  for (const page of all('.page')) page.hidden = page.id !== view;
  for (const b of all('nav [data-view]')) {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  $('content').focus({ preventScroll: true });
  window.scrollTo(0, 0);
  render();
}
for (const b of all('[data-view]')) b.onclick = () => navigate(b.dataset.view);
// Keep the unmoved original sleeve in place until the first optical frame.
// This lightweight handoff uses only the existing <img>. The 3D lens,
// drawing and navigation load later in the map module.
function fromSleeve() {
  const atlas = $('atlas'),
    jacket = document.querySelector('.cover img');
  if (
    !jacket?.naturalWidth ||
    !atlas.hidden ||
    !jacket.animate ||
    document.hidden ||
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    navigator.connection?.saveData
  )
    return;
  const rect = jacket.getBoundingClientRect();
  if (rect.width < 100 || rect.height > innerHeight || rect.top < 0 || rect.bottom > innerHeight) return;
  const cover = jacket.cloneNode(false);
  cover.alt = '';
  cover.setAttribute('aria-hidden', 'true');
  Object.assign(cover.style, {
    position: 'fixed',
    left: rect.x + 'px',
    top: rect.y + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px',
    pointerEvents: 'none',
    zIndex: 5,
  });
  const handles = [],
    events = ['resize', 'pointerdown', 'keydown', 'wheel', 'pagehide', 'touchstart'];
  let timer = setTimeout(cleanup, 430);
  function cleanup() {
    clearTimeout(timer);
    for (const event of events) window.removeEventListener(event, cleanup, true);
    for (const x of handles) x.cancel();
    cover.remove();
    delete atlas.sleeve;
  }
  function reveal() {
    const v = $('viewport'),
      b = v.getBoundingClientRect();
    const crop = [rect.top - b.top, b.right - rect.right, b.bottom - rect.bottom, rect.left - b.left]
      .map((x) => Math.max(0, x) + 'px')
      .join(' ');
    try {
      handles.push(
        v.animate([{ clipPath: 'inset(' + crop + ')' }, { clipPath: 'inset(0px 0px 0px 0px)' }], {
          duration: 850,
          easing: 'cubic-bezier(.6,.05,.18,1)',
        }),
      );
      handles.push(cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'both' }));
      for (const node of atlas.querySelectorAll(
        '#sight,#landmarks,#heading,.mapTools,.placeNote,#chartRail',
      )) {
        handles.push(
          node.animate([{ visibility: 'hidden' }, { visibility: 'visible' }], {
            duration: 1,
            delay: 590,
            fill: 'backwards',
          }),
        );
      }
      clearTimeout(timer);
      timer = setTimeout(cleanup, 920);
    } catch {
      cleanup();
    }
  }
  document.body.append(cover);
  atlas.sleeve = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, reveal, cleanup };
  for (const event of events) window.addEventListener(event, cleanup, { capture: true, passive: true });
}
document.querySelector('.cover').onclick = $('openGalaxy').onclick = () => {fromSleeve();field.route('galaxy')};
document.querySelector('nav [data-view="explore"]').onclick = () => field.route('galaxy');
const choice = $('choice');
for (const [label, ids] of [
  ['Four adjustable layers', ['H1', 'F1', 'F2']],
  ['Foreground studies · 16 s', ['M1', 'M2', 'M3']],
  ['Three binary systems · 16 s', ['V0', 'V1']],
  ['Teaching tones · 16 s', ['A1', 'A2']],
]) {
  const group = document.createElement('optgroup');
  group.label = label;
  for (const id of ids) group.append(new Option(id + ' · ' + catalog[id][0], id));
  choice.append(group);
}
const savedGroup = document.createElement('optgroup');
savedGroup.label = 'Saved on this browser';
function updateSaved() {
  savedGroup.remove();
  try {
    const value = localStorage.getItem(key);
    if (value) {
      const { mix, seconds } = decode(value);
      savedGroup.replaceChildren(new Option('Restore ' + mix.id + ' at ' + time(seconds), 'saved'));
      choice.prepend(savedGroup);
    }
  } catch {
    // Blocked storage and noncanonical saves are handled by explicit Restore.
  }
  choice.value = transport.mix.id;
}
updateSaved();
window.addEventListener('storage', (e) => {
  if (e.key === key || e.key === null) updateSaved();
});
const hasHistory = () => Boolean(transport.history.current || transport.history.items.length);
$('guide').onclick = () => field.route(hasHistory() ? 'trace' : 'tour');
for (const b of all('[data-length]')) {
  b.onclick = () => {
    if (b.getAttribute('aria-pressed') !== 'true') choose(b.dataset.length);
  };
}
function choose(id) {
  transport.replace({ ...transport.mix, id });
  feedback('');
}
choice.onchange = () => {
  if (choice.value === 'saved') {
    try {
      recall(localStorage.getItem(key));
      transport.setStatus(transport.status, 'Saved mix restored. Press play when ready.');
    } catch {
      updateSaved();
      transport.setStatus(transport.status, 'This save is no longer available.');
    }
  } else choose(choice.value);
};
$('toMix').onclick = () => {
  choose('H1');
  $('fader0').focus();
};
for (const b of all('[data-play]')) {
  b.disabled = false;
  b.onclick = () => {
    if (transport.status === 'loading') transport.stop();
    else if (transport.active) transport.pause();
    else transport.play();
  };
}
$('minimize').onclick = () => navigate(view === 'desk' ? 'listen' : 'desk');
$('stop').onclick = () => transport.stop();
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) transport.stop();
});
$('volume').oninput = (e) => {
  transport.mix.volume = Number(e.target.value);
  transport.adjust('volume');
};
$('quiet').onclick = () => {
  transport.mix.quiet = !transport.mix.quiet;
  transport.adjust();
};
$('seek').oninput = (e) => {
  drag = true;
  paintTime(+e.target.value);
};
$('seek').onchange = (e) => {
  drag = false;
  transport.seek(+e.target.value);
};
$('seek').onblur = $('seek').onpointercancel = () => {
  drag = false;
  paintTime(transport.position);
};

const rows = names.map((name, i) => {
  const row = document.createElement('div');
  row.className = 'layer';
  row.innerHTML =
    '<label for="fader' +
    i +
    '">' +
    name +
    '</label><input type="range" id="fader' +
    i +
    '" min="0" max="100"><output aria-hidden="true" for="fader' +
    i +
    '"></output><button aria-label="Mute ' +
    name +
    '">Mute</button><button aria-label="Solo ' +
    name +
    '">Solo</button>';
  const input = row.querySelector('input'),
    out = row.querySelector('output');
  input.oninput = () => {
    transport.mix.faders[i] = +input.value;
    transport.adjust(input.id);
  };
  const [mute, solo] = row.querySelectorAll('button');
  mute.onclick = () => {
    transport.mix.muted ^= 1 << i;
    transport.adjust();
  };
  solo.onclick = () => {
    transport.mix.solo ^= 1 << i;
    transport.adjust();
  };
  $('mixers').append(row);
  return (m) => {
    meter(input, m.faders[i]);
    out.value = input.value + '%';
    input.setAttribute('aria-label', name + (effective(m, i) ? '' : ' (silent)'));
    input.setAttribute('aria-valuetext', out.value);
    mute.setAttribute('aria-pressed', !!(m.muted & (1 << i)));
    solo.setAttribute('aria-pressed', !!(m.solo & (1 << i)));
    row.dataset.off = !effective(m, i);
  };
});
$('reset').onclick = () => {
  const { faders, muted, solo } = initial();
  Object.assign(transport.mix, { faders, muted, solo });
  transport.adjust();
};
for (const el of all('#volume,#mixers input'))
  el.addEventListener('change', () => transport.history.commit(el.id));
function snapshot() {
  const t = transport.position;
  if (Math.round(t * 1000) > maxMixMilliseconds) {
    feedback('This position exceeds the mix link limit. Stop to save from the beginning.');
    return null;
  }
  return encode(transport.mix, t);
}
let copyEpoch = 0;
function feedback(text) {
  copyEpoch++;
  $('feedback').textContent = text;
  $('fallback').hidden = true;
  $('copyField').value = '';
}
for (const el of all('#mixers input,#mixers button,#reset,#volume,#quiet,#seek,#stop')) {
  el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'click', () => {
    if (!$('fallback').hidden || $('feedback').textContent) feedback('');
    else copyEpoch++;
  });
}
function recall(value) {
  const { mix, seconds } = decode(value);
  feedback('');
  transport.replace(mix, seconds);
}
$('save').onclick = () => {
  const value = snapshot();
  if (!value) return;
  try {
    localStorage.setItem(key, value);
    updateSaved();
    feedback('Saved on this browser. Saving again replaces this mix.');
  } catch {
    feedback('Local storage is unavailable. Use Copy mix link instead.');
  }
};
$('restore').onclick = () => {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return feedback('No mix saved here yet.');
    recall(saved);
    feedback('Mix restored. Press play when ready.');
  } catch {
    feedback('Could not restore a valid saved mix.');
  }
};
$('forget').onclick = () => {
  try {
    localStorage.removeItem(key);
    updateSaved();
    feedback('Local save cleared. The current mix is unchanged.');
  } catch {
    feedback('Could not access local storage.');
  }
};
$('copy').onclick = async () => {
  const value = snapshot();
  if (!value) return;
  const url = location.origin + location.pathname + value;
  const epoch = ++copyEpoch;
  try {
    await navigator.clipboard.writeText(url);
    if (epoch === copyEpoch) feedback('Mix link copied.');
  } catch {
    if (epoch !== copyEpoch) return;
    feedback('Select and copy the link below.');
    $('fallback').hidden = false;
    $('copyField').value = url;
    $('copyField').select();
  }
};
function fromHash() {
  if (!location.hash) return;
  try {
    recall(location.hash);
    transport.setStatus(transport.status, 'Mix loaded. Press play when ready.');
  } catch {
    transport.setStatus(transport.status, 'Unrecognized link. No settings changed.');
  }
}
window.addEventListener('hashchange', fromHash);
window.addEventListener('pageshow', () => {
  drag = false;
  updateSaved();
  render();
});
window.addEventListener('pagehide', () => transport.pause());
let deskStamp = '',
  lastPaint = -Infinity;
function paintTime(sec) {
  if (view === 'desk') {
    const stamp = Number.isFinite(transport.duration)
      ? time(Math.ceil(transport.duration - sec))
      : time(sec);
    if (deskStamp !== stamp) {
      $('deskTime').textContent = stamp;
      $('deskTime').dataset.digits = stamp.length;
      deskStamp = stamp;
    }
  }
  $('elapsed').textContent = time(sec);
  if (!Number.isFinite(transport.duration)) return;
  meter($('seek'), sec);
  $('seek').setAttribute('aria-valuetext', time(sec) + ' of ' + time(transport.duration));
}
function tick(now) {
  if (!now || now - lastPaint >= 90) {
    lastPaint = now || performance.now();
    field.tick();
    if (!drag) paintTime(transport.position);
  }
  if (transport.status === 'playing') frame = requestAnimationFrame(tick);
}
function render() {
  const { mix: m, status, duration } = transport;
  const full = layered(m.id),
    isLong = long(m.id),
    continuous = m.id === 'F2';
  if (view === 'desk' && !isLong) {
    navigate('listen');
    return;
  }
  $('minimize').hidden = !isLong;
  if (view === 'desk') {
    $('deskLabel').textContent = continuous ? 'Continuous' : '25-minute focus';
    $('deskSetting').textContent = (personal(m) ? 'Personal mix' : 'Galaxy & binaries') + ' · Mono';
    $('deskState').textContent = continuous
      ? 'Time elapsed'
      : status === 'ended'
        ? 'Session complete'
        : 'Time remaining';
    $('deskHint').textContent = continuous
      ? 'No timer. Stop whenever you like.'
      : status === 'ended'
        ? 'Playback has stopped.'
        : 'Playback stops at zero.';
  }
  const currentLength = isLong ? m.id : 'H1';
  for (const b of all('[data-length]'))
    b.setAttribute('aria-pressed', b.dataset.length === currentLength);
  const action = isLong ? (continuous ? 'Play' : 'Start 25 min') : 'Play sample';
  const [title, detail] = catalog[m.id];
  const empty = m.quiet || !m.volume || (full && !m.faders.some((_, i) => effective(m, i)));
  const label = {
    ready: 'Ready',
    loading: 'Loading…',
    playing: 'Playing',
    paused: 'Paused',
    ended: 'Ended',
    error: 'Unavailable',
  }[status];
  const verb = {
    ready: 'Play',
    loading: 'Cancel',
    playing: 'Pause',
    paused: 'Resume',
    ended: 'Replay',
    error: 'Retry',
  }[status];
  const state = empty && status === 'playing' ? 'Muted' : label;
  if ($('status').textContent !== state) $('status').textContent = state;
  $('choice').value = m.id;
  $('volume').setAttribute('aria-valuetext', m.volume + ' percent');
  meter($('volume'), m.volume);
  $('percent').textContent = m.volume + '%';
  $('quiet').setAttribute('aria-pressed', m.quiet);
  $('quiet').title = m.quiet ? 'Unmute' : 'Mute';
  $('quiet')
    .querySelector('use')
    .setAttribute('href', m.quiet ? '#i-quiet' : '#i-sound');
  const icon = status === 'playing' ? 'pause' : status === 'loading' ? 'stop' : 'play';
  for (const b of all('[data-play]')) {
    b.querySelector('use').setAttribute('href', '#i-' + icon);
    b.setAttribute(
      'aria-label',
      (b.classList.contains('heroPlay') && status === 'ready' ? action : verb) + ' · ' + title
    );
  }
  $('heroText').textContent = status === 'ready' ? action : verb;
  $('guide').querySelector('span').textContent = hasHistory() ? 'What did I hear?' : 'Take the tour';
  $('caption').textContent =
    (personal(m) ? 'Personal mix' : 'Simulation') +
    ' · Mono · ' +
    (isLong ? 'Generated live' : '16 seconds');
  $('seek').hidden = $('duration').hidden = continuous;
  $('unlimited').hidden = !continuous;
  if (!continuous) {
    $('seek').max = duration;
    $('duration').textContent = time(duration);
  }
  $('mixers').hidden = $('mixHint').hidden = $('reset').hidden = !full;
  $('single').hidden = full;
  $('single').querySelector('p').textContent = detail + ' This is a single fixed mix.';
  $('mixName').textContent = title;
  $('description').textContent = m.id + ' · ' + detail;
  rows.forEach((update) => update(m));
  const hint =
    transport.message ||
    (empty
      ? m.quiet
        ? 'Output muted. Use the speaker button to listen.'
        : !m.volume
          ? 'Master volume is zero.'
          : 'No audible layers. Check mute, solo and faders in Create.'
      : '');
  if ($('notice').textContent !== hint) $('notice').textContent = hint;
  $('notice').hidden = !hint;
  field.render();
  cancelAnimationFrame(frame);
  tick();
}
render();
fromHash();
// Keep the static help and working reload link on dependency or CSS failure.
if (getComputedStyle(document.documentElement).getPropertyValue('--dock')) {
  $('record').removeAttribute('inert');
  $('record').hidden = false;
  $('boot').hidden = true;
}
