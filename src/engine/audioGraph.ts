// Preview mixer: clip gains feed per-track buses (EQ → compressor → pan → meter),
// which feed the master bus (gain → meter → speakers). Mirrors busFilters().
import { compActive, defaultComp, defaultEq, eqActive, fromDb } from "../model/audio";
import type { Project, Track } from "edit-shared/model/project";
import { startLoudness } from "./loudness";

interface Bus {
  input: GainNode;
  hp: BiquadFilterNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  makeup: GainNode;
  pan: StereoPannerNode;
  meter: AnalyserNode;
  /** Splits channels for the L/R meter. */
  meterL: AnalyserNode;
  meterR: AnalyserNode;
}

let ctx: AudioContext | null = null;
let master: { gain: GainNode; meterL: AnalyserNode; meterR: AnalyserNode } | null = null;
const buses = new Map<string, Bus>();
/** The project is silenced while recording a voiceover without headphones. */
let silenced = false;

export function audioContext() {
  ctx ??= new AudioContext({ latencyHint: "interactive" });
  return ctx;
}

function stereoMeter(c: AudioContext, from: AudioNode) {
  const split = c.createChannelSplitter(2);
  const l = c.createAnalyser();
  const r = c.createAnalyser();
  for (const a of [l, r]) {
    a.fftSize = 2048;
    a.smoothingTimeConstant = 0;
  }
  from.connect(split);
  split.connect(l, 0);
  split.connect(r, 1);
  return [l, r] as const;
}

function masterBus() {
  if (master) return master;
  const c = audioContext();
  const gain = c.createGain();
  gain.connect(c.destination);
  const [meterL, meterR] = stereoMeter(c, gain);
  master = { gain, meterL, meterR };
  return master;
}

/** Starts the loudness meter on the master bus (what is heard). */
export function measureMaster(): Promise<void> {
  return startLoudness(audioContext(), masterBus().gain);
}

/** The input node clips on `trackId` connect to. */
export function trackInput(trackId: string): AudioNode {
  let bus = buses.get(trackId);
  if (!bus) {
    const c = audioContext();
    const input = c.createGain();
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.Q.value = Math.SQRT1_2;
    const low = c.createBiquadFilter();
    low.type = "lowshelf";
    const mid = c.createBiquadFilter();
    mid.type = "peaking";
    const high = c.createBiquadFilter();
    high.type = "highshelf";
    const comp = c.createDynamicsCompressor();
    const makeup = c.createGain();
    const pan = c.createStereoPanner();
    const meter = c.createAnalyser();
    input.connect(hp).connect(low).connect(mid).connect(high).connect(comp).connect(makeup).connect(pan);
    pan.connect(masterBus().gain);
    pan.connect(meter);
    const [meterL, meterR] = stereoMeter(c, pan);
    bus = { input, hp, low, mid, high, comp, makeup, pan, meter, meterL, meterR };
    buses.set(trackId, bus);
  }
  return bus.input;
}

/** Silences the project's sound (what is heard only, never the export). */
export function silenceProject(on: boolean, p: Project) {
  silenced = on;
  syncMixer(p);
}

/** Applies the project's mixer settings to the live graph. */
export function syncMixer(p: Project) {
  if (!ctx) return;
  const now = ctx.currentTime;
  const set = (param: AudioParam, v: number) => param.setTargetAtTime(v, now, 0.01);
  for (const track of p.tracks) {
    const bus = buses.get(track.id);
    if (!bus) continue;
    const eq = track.eq ?? defaultEq();
    const on = eqActive(track.eq);
    // A disabled band is a flat filter, which passes sound unchanged.
    set(bus.hp.frequency, on && eq.highPass.on ? eq.highPass.freq : 1);
    set(bus.low.frequency, eq.low.freq);
    set(bus.low.gain, on ? eq.low.gain : 0);
    set(bus.mid.frequency, eq.mid.freq);
    set(bus.mid.Q, eq.mid.q);
    set(bus.mid.gain, on ? eq.mid.gain : 0);
    set(bus.high.frequency, eq.high.freq);
    set(bus.high.gain, on ? eq.high.gain : 0);
    const comp = track.comp ?? defaultComp();
    const compOn = compActive(track.comp);
    set(bus.comp.threshold, compOn ? comp.threshold : 0);
    set(bus.comp.ratio, compOn ? Math.max(1, comp.ratio) : 1);
    set(bus.comp.knee, 2.8);
    set(bus.comp.attack, comp.attack / 1000);
    set(bus.comp.release, comp.release / 1000);
    set(bus.makeup.gain, compOn ? Math.max(1, fromDb(comp.makeup)) : 1);
    set(bus.pan.pan, track.pan ?? 0);
  }
  if (master) set(master.gain.gain, silenced ? 0 : (p.masterVolume ?? 1));
}

const scratch = new Float32Array(2048);

function peak(a: AnalyserNode): number {
  a.getFloatTimeDomainData(scratch);
  let m = 0;
  for (const v of scratch) m = Math.max(m, Math.abs(v));
  return m;
}

/** Current [left, right] peak levels (linear) of a track, or of the master bus. */
export function meterLevels(trackId: string | "master"): [number, number] {
  if (trackId === "master") return master ? [peak(master.meterL), peak(master.meterR)] : [0, 0];
  const bus = buses.get(trackId);
  return bus ? [peak(bus.meterL), peak(bus.meterR)] : [0, 0];
}

/** Frequency response (dB) of a track's EQ at the given frequencies, for drawing the curve. */
export function eqResponse(track: Track, freqs: Float32Array<ArrayBuffer>): Float32Array {
  const c = audioContext();
  const eq = track.eq ?? defaultEq();
  const on = eqActive(track.eq);
  const total = new Float32Array(freqs.length);
  const mag = new Float32Array(freqs.length);
  const phase = new Float32Array(freqs.length);
  const filters: [BiquadFilterType, number, number, number][] = [
    ["highpass", on && eq.highPass.on ? eq.highPass.freq : 1, Math.SQRT1_2, 0],
    ["lowshelf", eq.low.freq, 1, on ? eq.low.gain : 0],
    ["peaking", eq.mid.freq, eq.mid.q, on ? eq.mid.gain : 0],
    ["highshelf", eq.high.freq, 1, on ? eq.high.gain : 0],
  ];
  for (const [type, freq, q, gain] of filters) {
    const node = c.createBiquadFilter();
    node.type = type;
    node.frequency.value = freq;
    node.Q.value = q;
    node.gain.value = gain;
    node.getFrequencyResponse(freqs, mag, phase);
    for (let i = 0; i < freqs.length; i++) total[i] += 20 * Math.log10(Math.max(1e-6, mag[i]));
  }
  return total;
}

/** Current compressor gain reduction of a track, dB (0 when idle). */
export function gainReduction(trackId: string): number {
  return buses.get(trackId)?.comp.reduction ?? 0;
}
