// Loudness meter (EBU R128 / ITU-R BS.1770): K-weighted energy of the master mix in
// 100 ms blocks, from an AudioWorklet that sees every sample, gives momentary (400 ms),
// short-term (3 s) and gated integrated loudness.

/** Biquad coefficients [b0, b1, b2, a1, a2] of the two K-weighting stages at sample rate `fs`. */
export function kWeighting(fs: number): [number[], number[]] {
  // Pre-filter (high shelf, +4 dB) and RLB high-pass, as in libebur128.
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const highPass = [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  return [shelf, highPass];
}

/** LUFS of a mean-square energy (sum over channels); -Infinity for silence. */
export const lufs = (energy: number) => (energy > 0 ? -0.691 + 10 * Math.log10(energy) : -Infinity);

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Readings from 100 ms block energies: the last 4 are momentary, the last 30 short-term. */
export class LoudnessReadings {
  private blocks: number[] = [];
  /** Highest short-term loudness since the last reset. */
  maxShortTerm = -Infinity;

  add(energy: number) {
    this.blocks.push(energy);
    const s = this.shortTerm();
    if (this.blocks.length >= 30 && s > this.maxShortTerm) this.maxShortTerm = s;
  }

  reset() {
    this.blocks = [];
    this.maxShortTerm = -Infinity;
  }

  /** Seconds measured since the last reset. */
  get seconds() {
    return this.blocks.length / 10;
  }

  momentary() {
    return this.blocks.length >= 4 ? lufs(mean(this.blocks.slice(-4))) : -Infinity;
  }

  shortTerm() {
    return this.blocks.length >= 30 ? lufs(mean(this.blocks.slice(-30))) : -Infinity;
  }

  /** Integrated: 400 ms gating blocks (75 % overlap), absolute gate -70 LUFS, then relative gate -10 LU. */
  integrated() {
    const gating: number[] = [];
    for (let i = 0; i + 4 <= this.blocks.length; i++) gating.push(mean(this.blocks.slice(i, i + 4)));
    const loud = gating.filter((e) => lufs(e) > -70);
    if (!loud.length) return -Infinity;
    const threshold = lufs(mean(loud)) - 10;
    const kept = loud.filter((e) => lufs(e) > threshold);
    return kept.length ? lufs(mean(kept)) : -Infinity;
  }
}

/** The worklet: K-weights each channel and posts the mean-square energy of every 100 ms. */
const WORKLET = `
class KLoudness extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const [shelf, hp] = options.processorOptions.k;
    this.stages = [shelf, hp];
    this.state = [];
    this.sum = 0;
    this.count = 0;
    this.block = Math.round(sampleRate / 10);
  }
  process(inputs) {
    const chans = inputs[0] || [];
    const n = chans.length ? chans[0].length : 128;
    for (let c = 0; c < chans.length; c++) {
      const x = chans[c];
      const st = (this.state[c] ||= [[0, 0, 0, 0], [0, 0, 0, 0]]);
      for (let i = 0; i < n; i++) {
        let v = x[i];
        for (let s = 0; s < 2; s++) {
          const [b0, b1, b2, a1, a2] = this.stages[s];
          const z = st[s];
          const y = b0 * v + b1 * z[0] + b2 * z[1] - a1 * z[2] - a2 * z[3];
          z[1] = z[0]; z[0] = v; z[3] = z[2]; z[2] = y;
          v = y;
        }
        this.sum += v * v;
      }
    }
    this.count += n;
    if (this.count >= this.block) {
      this.port.postMessage(this.sum / this.count);
      this.sum = 0;
      this.count = 0;
    }
    return true;
  }
}
registerProcessor("k-loudness", KLoudness);
`;

export const readings = new LoudnessReadings();
let started: Promise<void> | null = null;

/** Starts measuring what `source` (the master bus) plays; safe to call repeatedly. */
export function startLoudness(c: AudioContext, source: AudioNode): Promise<void> {
  started ??= (async () => {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await c.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(c, "k-loudness", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 2,
      channelCountMode: "explicit",
      processorOptions: { k: kWeighting(c.sampleRate) },
    });
    node.port.onmessage = (e) => readings.add(e.data as number);
    source.connect(node);
    // Silent output to the speakers keeps the node running.
    node.connect(c.destination);
  })().catch((e) => {
    started = null;
    throw e;
  });
  return started;
}
