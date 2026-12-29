import { channels, duration, effective, layered, long } from './catalog.mjs';
import { History } from './history.mjs';
import { hashes, stars } from './data.mjs';

import { glide, gate, lead, stopFade, stopTail } from './envelope.mjs';
async function verified(id, path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw Error('Audio request failed (HTTP ' + response.status + ').');
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('');
  if (hex !== hashes[id]) throw Error('The audio file is damaged or incomplete.');
  return bytes;
}
async function load(ctx, id, signal) {
  const bytes = await verified(id, './audio/' + id + '.wav', signal);
  // SHA-verified mono little-endian PCM. Keep the original sample grid until playback.
  const pcm = new DataView(bytes, 44),
    buffer = ctx.createBuffer(1, pcm.byteLength / 2, new DataView(bytes).getUint32(24, true));
  const x = buffer.getChannelData(0);
  for (let i = 0; i < x.length; i++) x[i] = pcm.getInt16(i * 2, true) / 32768;
  return buffer;
}

// A native, same-rate sample counter goes only to the processor's control
// input. None of its samples reach the four sound outputs. Keep one small
// buffer per context. Each restart has a new, individually scheduled reader.
const counters = new WeakMap();
export function openStream(ctx, options) {
  const size = 16384;
  if (!counters.has(ctx)) {
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const values = buffer.getChannelData(0);
    for (let j = 0; j < size; j++) values[j] = (j + 1) / size;
    counters.set(ctx, buffer);
  }
  const counter = new AudioBufferSourceNode(ctx, { buffer: counters.get(ctx), loop: true });
  const node = new AudioWorkletNode(ctx, 'galaxy-1', {
    numberOfInputs: 1,
    numberOfOutputs: 4,
    outputChannelCount: [1, 1, 1, 1],
    processorOptions: { ...options, counterSize: size },
  });
  counter.connect(node);
  counter.start(options.startFrame / ctx.sampleRate);
  // A timed session also releases the native source if the page thread is
  // asleep when the final worklet message is posted.
  if (Number.isFinite(options.frames)) {
    counter.stop((options.startFrame + options.frames) / ctx.sampleRate + 0.1);
  }
  return { node, counter };
}

export class Transport {
  constructor(mix, change) {
    this.history = new History();
    this.mix = mix;
    this.change = change;
    this.status = 'ready';
    this.offset = 0;
    this.cache = new Map();
    this.notBefore = 0;
  }
  get duration() {
    return duration(this.mix);
  }
  get position() {
    return this.positionAt(this.ctx?.currentTime ?? 0);
  }
  positionAt(time) {
    if (!this.active?.when) return this.offset;
    return Math.min(this.duration, this.offset + Math.max(0, time - this.active.when));
  }
  setStatus(state, message = '') {
    this.status = state;
    this.message = message;
    this.change();
    clearTimeout(this.idle);
    if (!this.active && this.ctx?.state === 'running') {
      this.idle = setTimeout(() => {
        if (!this.active && this.ctx.state === 'running') {
          this.ctx.suspend().catch((error) => {
            if (this.ctx.state !== 'closed') console.warn('Could not suspend idle audio', error);
          });
        }
      }, 2000);
    }
  }
  async prepare() {
    if (!this.ctx || this.ctx.state === 'closed') {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw Error('This browser cannot play Web Audio.');
      const ctx = (this.ctx = new Audio());
      this.notBefore = 0;
      this.output = ctx.createGain();
      this.output.connect(ctx.destination);
      this.output.gain.value = this.level();
      ctx.onstatechange = () => {
        if (ctx !== this.ctx || ctx.state === 'running' || !this.active?.when) return;
        this.halt(true);
        this.setStatus('paused', 'Audio was interrupted. Press Resume to reconnect.');
      };
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }
  level() {
    return this.mix.quiet ? 0 : this.mix.volume / 100;
  }
  gain(i) {
    return layered(this.mix.id) ? effective(this.mix, i) : this.mix.id.startsWith('A') ? 0.55 : 1;
  }
  adjust(slider) {
    if (this.status === 'playing') this.history.capture(this.mix, this.position, slider);
    const ctx = this.ctx;
    if (ctx && ctx.state !== 'closed') {
      const now = ctx.currentTime;
      glide(this.output.gain, this.level(), now, 0.045);
      if (!this.active?.when) this.notBefore = Math.max(this.notBefore, now + lead + 0.045);
      this.active?.nodes.forEach((n, i) => glide(n.gain, this.gain(i), now, 0.065));
    }
    this.change();
  }
  async play() {
    if (this.active) return;
    if (this.offset >= this.duration) this.offset = 0;
    const a = (this.active = { sources: [], nodes: [], abort: new AbortController() });
    this.setStatus('loading');
    const fail = (message) => {
      if (this.active !== a) return;
      this.halt(true);
      this.setStatus('error', message + ' Press Retry.');
    };
    a.timer = setTimeout(() => fail('Audio took too long to load.'), 15000);
    try {
      await this.prepare();
      if (this.active !== a) return;
      const ctx = this.ctx;
      if (long(this.mix.id)) {
        await this.stream(a, ctx, fail);
        return;
      }
      const ids = channels(this.mix.id);
      const buffers = await Promise.all(
        ids.map(async (id) => {
          if (this.cache.has(id)) return this.cache.get(id);
          const buffer = await load(ctx, id, a.abort.signal);
          if (this.active === a) this.cache.set(id, buffer);
          return buffer;
        })
      );
      if (this.active !== a) return;
      if (ctx.state !== 'running') throw Error('Audio output is unavailable.');
      clearTimeout(a.timer);
      a.bus = ctx.createGain();
      a.bus.gain.value = 0;
      a.bus.connect(this.output);
      for (const [i, buffer] of buffers.entries()) {
        const n = ctx.createGain(),
          src = ctx.createBufferSource();
        n.gain.value = this.gain(i);
        src.buffer = buffer;
        src.connect(n);
        n.connect(a.bus);
        a.sources.push(src);
        a.nodes.push(n);
      }
      const when = (a.when = Math.max(ctx.currentTime + 0.04, this.notBefore));
      const remaining = this.duration - this.offset;
      gate(a.bus.gain, when, remaining, 0.04, this.mix.id.startsWith('A') ? 0.4 : 0);
      a.sources[0].onended = () => {
        if (this.active !== a) return;
        this.halt(false);
        this.offset = this.duration;
        this.setStatus('ended');
      };
      for (const src of a.sources) src.start(when, this.offset, remaining);
      this.history.capture(this.mix, this.offset);
      this.setStatus('playing');
    } catch (error) {
      fail(error.message || 'Playback failed.');
    }
  }
  async stream(a, ctx, fail) {
    if (!ctx.audioWorklet || !window.AudioWorkletNode)
      throw Error(
        'Long listening needs a browser with AudioWorklet support over HTTPS. Short samples are available.'
      );
    if (ctx.sampleRate < 8192) throw Error('The output sample rate is too low. Choose a sample.');
    // A failed module request must not poison the next retry.
    if (this.moduleContext !== ctx) {
      try {
        await ctx.audioWorklet.addModule('./voice.mjs');
        this.moduleContext = ctx;
      } catch (error) {
        if (this.active === a) await ctx.close();
        throw Error('Could not load the continuous sound engine.');
      }
    }
    if (this.active !== a) return;
    if (!this.kernels) {
      const bytes = await verified('kernels', './kernels.json', a.abort.signal);
      this.kernels = JSON.parse(new TextDecoder().decode(bytes));
    }
    const kernels = this.kernels;
    if (this.active !== a) return;
    if (ctx.state !== 'running') throw Error('Audio was interrupted.');
    clearTimeout(a.timer);
    const rate = ctx.sampleRate,
      frames = Math.round((this.duration - this.offset) * rate);
    const startFrame = Math.ceil((ctx.currentTime + 0.15) * rate);
    const { node, counter } = openStream(ctx, {
      kernels,
      stars,
      startFrame,
      frames,
      offset: this.offset,
    });
    a.processor = node;
    a.counter = counter;
    counter.onended = () => {
      a.counterEnded = true;
    };
    const when = (a.when = startFrame / rate);
    a.bus = ctx.createGain();
    a.bus.gain.value = 0;
    a.bus.connect(this.output);
    for (let i = 0; i < 4; i++) {
      const n = ctx.createGain();
      n.gain.value = this.gain(i);
      node.connect(n, i);
      n.connect(a.bus);
      a.nodes.push(n);
    }
    const span = frames / rate;
    gate(a.bus.gain, when, span, this.offset === 0 ? 0.4 : 0.04, 0.65);
    node.onprocessorerror = () => fail('Audio rendering stopped.');
    node.port.onmessage = ({ data }) => {
      if (this.active !== a) return;
      if (data.error) return fail(data.error);
      if (data.ended) {
        if (data.frames !== frames) return fail('Incomplete playback.');
        this.halt(false);
        this.offset = this.duration;
        this.setStatus('ended');
      }
    };
    this.history.capture(this.mix, this.offset);
    this.setStatus('playing');
  }
  halt(keep) {
    // Share a single audio-clock reading between history, the resume point
    // and the fade. Consecutive reads can straddle a render quantum.
    const t = this.ctx?.currentTime ?? 0;
    const position = this.positionAt(t);
    this.history.close(position);
    this.offset = keep ? position : 0;
    const a = this.active;
    if (!a) return;
    this.active = null;
    clearTimeout(a.timer);
    a.abort.abort();
    if (!a.bus) return;
    const tail = a.when && a.when <= t && this.ctx.state === 'running' ? stopTail : 0;
    if (tail) glide(a.bus.gain, 0, t, stopFade);
    else {
      a.bus.gain.cancelScheduledValues(t);
      a.bus.gain.setValueAtTime(0, t);
      a.bus.disconnect();
    }
    this.notBefore = t + tail + 0.01;
    if (a.processor) {
      a.processor.port.onmessage = null;
      a.processor.onprocessorerror = null;
      // Leave the control input available through the entire fade. Stopping it
      // inside the last render quantum could invalidate that quantum if the
      // stop message arrives later, or if the boundary rounds by a sample.
      a.processor.port.postMessage({ stop: Math.ceil((t + tail) * this.ctx.sampleRate) });
      // Retire this graph when its native counter ends. A fixed wall timer
      // could cut a paused clock short or land inside a subsequent attack.
      const dispose = () => {
        a.counter.onended = null;
        a.counter.disconnect();
        a.processor.disconnect();
        a.processor.port.close();
        for (const n of [...a.nodes, a.bus]) n.disconnect();
      };
      if (tail && !a.counterEnded) {
        a.counter.onended = dispose;
        a.counter.stop(t + tail + 0.04);
      } else {
        if (!a.counterEnded) a.counter.stop(t);
        dispose();
      }
      return;
    }
    for (const src of a.sources) {
      src.onended = null;
      try {
        src.stop(t + tail);
      } catch (e) {
        if (e.name !== 'InvalidStateError') throw e;
      }
    }
    setTimeout(() => {
      for (const n of [...a.sources, ...a.nodes, a.bus]) n.disconnect();
    }, 180);
  }
  pause() {
    if (this.active) {
      this.halt(true);
      this.setStatus('paused');
    }
  }
  stop() {
    this.halt(false);
    this.setStatus('ready');
  }
  seek(sec) {
    const resume = this.status === 'playing';
    this.halt(false);
    this.offset = Math.max(0, Math.min(sec, this.duration));
    if (this.offset === this.duration) this.setStatus('ended');
    else if (resume) this.play();
    else this.setStatus(this.offset ? 'paused' : 'ready');
  }
  replace(mix, sec = 0) {
    this.halt(false);
    this.mix = mix;
    this.offset = sec;
    if (this.output && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      glide(this.output.gain, this.level(), now, 0.045);
      this.notBefore = Math.max(this.notBefore, now + lead + 0.045);
    }
    this.setStatus(sec === this.duration ? 'ended' : sec ? 'paused' : 'ready');
  }
}
