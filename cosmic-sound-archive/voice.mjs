import { Stream } from './stream.mjs';
// Each callback must contain the next consecutive sequence of native
// sample indices. The JS callback timestamp can be stale for a block on
// some hosts. Use it only to disambiguate whole turns of the counter.
class Galaxy extends AudioWorkletProcessor {
  constructor({ processorOptions: opts }) {
    super();
    this.source = new Stream(opts.kernels, opts.stars, sampleRate, opts.offset);
    this.start = opts.startFrame;
    this.size = opts.counterSize;
    this.length = opts.frames;
    this.stop = Infinity;
    this.done = false;
    this.port.onmessage = ({ data }) => {
      this.stop = data.stop - this.start;
    };
    this.ch = [null, null, null, null];
  }
  fail() {
    this.port.postMessage({ error: 'The audio clock missed a block.' });
    this.done = true;
    return false;
  }
  process(inputs, outputs) {
    if (this.done) return false;
    const frame = this.source.frame;
    if (frame >= this.stop) return false;
    const control = inputs[0][0];
    const n = outputs[0][0].length;
    let left = 0;
    if (!frame) {
      if (control) {
        while (left < n && control[left] === 0) left++;
      }
      if (!control || left === n) {
        if (currentFrame > this.start + this.size / 2) return this.fail();
        return true;
      }
    }
    const right = Math.min(n, left + this.length - frame, left + this.stop - frame);
    if (!control || Math.abs(currentFrame + left - (this.start + frame)) >= this.size / 2)
      return this.fail();
    for (let j = left; j < right; j++) {
      const expected = ((frame + j - left) & (this.size - 1)) + 1;
      if (control[j] * this.size !== expected) return this.fail();
    }
    for (let i = 0; i < 4; i++) this.ch[i] = outputs[i][0];
    this.source.write(this.ch, left, right);
    if (this.source.frame === this.length) {
      this.done = true;
      this.port.postMessage({ ended: true, frames: this.source.frame });
      return false;
    }
    return this.source.frame < this.stop;
  }
}
registerProcessor('galaxy-1', Galaxy);
