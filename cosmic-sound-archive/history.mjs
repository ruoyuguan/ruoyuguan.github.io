import { catalog, names, duration, effective, encode, layered, long } from './catalog.mjs';
import { stars } from './data.mjs';
import { lesson } from './inputs.mjs';
import { modulation } from './orbit.mjs';

export class History {
  items = [];
  serial = 0;
  current = null;
  capture(mix, t, slider) {
    const key = encode(mix, 0);
    if (this.current?.key === key) return;
    this.close(t, slider);
    this.current = { slider, key, id: ++this.serial, start: t, mix: structuredClone(mix) };
  }
  commit(slider) {
    if (this.current?.slider === slider) this.current.slider = null;
  }
  close(t, continuing) {
    if (!this.current) return;
    // A pointer may issue dozens of targets per second. Do not crowd out
    // an earlier setting with intermediate targets the fader never reached.
    // Leave the omitted ramp times as gaps, without extending old segments.
    const elapsed = t - this.current.start;
    const ramp = continuing === 'volume' ? 0.045 : 0.065;
    const transient = continuing && this.current.slider === continuing && elapsed < ramp;
    if (elapsed > 0 && !transient) {
      this.items.unshift({ ...this.current, end: t });
      this.items.length = Math.min(8, this.items.length);
    }
    this.current = null;
  }
  list(t) {
    return (
      this.current && t > this.current.start ? [{ ...this.current, end: t }, ...this.items] : this.items
    ).slice(0, 8);
  }
}
const $ = (id) => document.getElementById(id);
const secs = (s) => s.toFixed(3) + ' s';
export function receipt(player) {
  let previous = '',
    target = null,
    chosen = 0,
    follow = true;
  const at = $('moment');
  const history = $('history');
  const render = () => {
    const list = player.history.list(player.position);
    if (!list.some((x) => x.id === +history.value)) history.value = '';
    const signature = list.map((x) => x.id).join('-');
    if (signature !== previous) {
      history.replaceChildren();
      for (const [i, item] of list.entries())
        history.add(
          new Option((i === 0 ? 'Latest · ' : '') + item.mix.id + ' · from ' + secs(item.start), item.id)
        );
      if (list.length) history.selectedIndex = 0;
      previous = signature;
    }
    history.parentElement.hidden = !list.length;
    document.querySelector('label[for=history]').hidden = !list.length;
    $('recall').hidden = at.parentElement.hidden = !list.length;
    const box = $('receipt');
    box.replaceChildren();
    const add = (tag, text) => {
      const e = document.createElement(tag);
      e.textContent = text;
      box.append(e);
    };
    if (!list.length) {
      add('h3', 'Nothing played yet');
      add('p', 'Press Play on the record. Return here to see the layers and transformations you heard.');
      return;
    }
    const item = list.find((x) => x.id === +history.value) || list[0];
    const { mix: m, start, end } = item;
    if (item.id !== chosen) {
      chosen = item.id;
      follow = true;
    }
    const last = Math.max(start, end - 0.001);
    at.min = start;
    at.max = last;
    // A completed track otherwise recalls only its last (nearly silent)
    // millisecond. Leave a four-second lead-in, bounded by this mix segment.
    const ended = Number.isFinite(end) && Math.abs(end - duration(m)) < 0.001;
    if (follow) at.value = ended ? Math.max(start, end - 4) : last;
    const t = +at.value;
    $('momentText').textContent = ' · ' + secs(t);
    at.setAttribute('aria-valuetext', secs(t));
    at.style.setProperty('--value', (100 * (t - start)) / (last - start || 1) + '%');
    target = { mix: m, seconds: t };
    add('h3', m.id + ' · ' + catalog[m.id][0]);
    add('p', secs(start) + ' – ' + secs(end) + ' · ' + (m.quiet ? 'Muted' : 'Master ' + m.volume + '%'));
    add('p', catalog[m.id][1]);
    if (long(m.id))
      add(
        'p',
        'Continuous synthesis · M3 spectrum with three V1-style pulse layers. The displayed time is elapsed listening time.'
      );
    if (m.id === 'H1') add('p', 'M3 wide foreground + V1 pulse layers · 2 to 1 RMS before fades.');
    if (m.id.startsWith('M'))
      add(
        'p',
        'Sangria annual mean · ' +
          { M1: '33.66–504.92 Hz', M2: '30–1,200 Hz', M3: '55–1,800 Hz' }[m.id] +
          ' · synthetic phases.'
      );
    if (layered(m.id)) {
      for (const [i, name] of names.entries()) {
        const gain = effective(m, i);
        add(
          'li',
          name +
            ' · ' +
            (gain ? Math.round(gain * 100) + '%' : 'off') +
            (i && gain ? ' · pulse ×' + modulation(stars[i - 1], t).toFixed(3) : '')
        );
      }
    }
    if (m.id === 'V0' || m.id === 'V1') {
      for (const s of stars)
        add(
          'li',
          s.source +
            ' · pitch setting ' +
            s.center_Hz.toFixed(2) +
            ' Hz' +
            (m.id === 'V1' ? ' · pulse ×' + modulation(s, t).toFixed(3) : ' · no added pulse')
        );
    }
    if (m.id === 'A1' || m.id === 'A2') {
      const [a, b] = lesson.tone_Hz;
      add(
        'p',
        'At ' +
          secs(t) +
          ' the teaching model is ' +
          ((t * lesson.scale) / 86400).toFixed(4) +
          ' days from its chosen origin. ' +
          (m.id === 'A1'
            ? 'One tone at ' + a.toFixed(4) + ' Hz.'
            : 'Two tones, ' +
              a.toFixed(4) +
              ' and ' +
              b.toFixed(7) +
              ' Hz. Relative envelope ' +
              Math.abs(Math.cos(Math.PI * lesson.delta_Hz * t)).toFixed(3) +
              '.')
      );
    } else {
      add(
        'p',
        'At ' +
          secs(t) +
          ', the clock measures playback only. No unique physical instant corresponds to this sound.'
      );
    }
    add(
      'small',
      'Levels are settings before master volume and fades. Pulses are designed multipliers at the selected position. Level changes include a 10 ms scheduling delay and take up to 75 ms to settle.'
    );
    const rows = box.querySelectorAll('li');
    if (rows.length) {
      const ul = document.createElement('ul');
      rows[0].before(ul);
      ul.append(...rows);
    }
  };
  at.oninput = () => {
    follow = false;
    render();
  };
  history.onchange = render;
  $('recall').onclick = () => {
    if (target) {
      const { mix, seconds } = structuredClone(target);
      player.replace(mix, seconds);
      player.setStatus('paused', 'Moment loaded. Press Resume to hear it.');
    }
  };
  return render;
}
