/** Sounds and music, made on the spot from tones and noise. */
import type { GameEvent } from '../engine';

export type Cue = 'tap' | 'move' | 'turn' | 'hold' | 'drop' | 'lock' | 'clear' | 'stack' | 'level' | 'coming' | 'rise' | 'cancel' | 'attack' | 'count' | 'go' | 'win' | 'lose';

let context: AudioContext | null = null;
let effects: GainNode;
let tune: GainNode;
let noise: AudioBuffer;
let volumes = { sound: 0.7, music: 0.4, vibration: true };
let playing = false;
let bar = 0;
let due = 0;
let timer: ReturnType<typeof setInterval> | undefined;

export function setVolumes(wanted: { sound: number; music: number; vibration: boolean }): void {
  volumes = wanted;
  if (!context) return;
  effects.gain.value = volumes.sound;
  tune.gain.value = volumes.music * 0.5;
}

/** Browsers only allow sound after the first touch. */
export function listen(): void {
  const wake = () => {
    if (!context) {
      context = new AudioContext();
      const limit = new DynamicsCompressorNode(context);
      limit.connect(context.destination);
      effects = new GainNode(context);
      tune = new GainNode(context);
      effects.connect(limit);
      tune.connect(limit);
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let n = 0; n < data.length; n++) data[n] = Math.random() * 2 - 1;
      setVolumes(volumes);
    }
    if (document.visibilityState === 'visible') void context.resume();
  };
  window.addEventListener('pointerdown', wake);
  window.addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', () => void (document.hidden ? context?.suspend() : context?.resume()));
}

function tone(type: OscillatorType, from: number, to: number, length: number, volume: number, delay = 0, out = effects, start = context!.currentTime + delay): void {
  const source = new OscillatorNode(context!, { type, frequency: from });
  const gain = new GainNode(context!, { gain: 0 });
  source.frequency.setValueAtTime(from, start);
  source.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(gain).connect(out);
  source.start(start);
  source.stop(start + length);
}

function hiss(type: BiquadFilterType, from: number, to: number, length: number, volume: number, out = effects, start = context!.currentTime): void {
  const source = new AudioBufferSourceNode(context!, { buffer: noise, loop: true });
  const filter = new BiquadFilterNode(context!, { type, frequency: from });
  const gain = new GainNode(context!, { gain: 0 });
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(start);
  source.stop(start + length);
}

const chord = (notes: number[], length: number, volume: number, gap: number) => notes.forEach((f, n) => tone('triangle', f, f, length, volume, n * gap));

const CUES: Record<Cue, () => void> = {
  tap: () => tone('triangle', 620, 480, 0.06, 0.12),
  move: () => tone('triangle', 330, 300, 0.035, 0.09),
  turn: () => tone('triangle', 480, 560, 0.05, 0.11),
  hold: () => { tone('sine', 420, 640, 0.09, 0.14); },
  drop: () => { hiss('lowpass', 900, 120, 0.12, 0.4); tone('sine', 150, 55, 0.12, 0.4); },
  lock: () => { hiss('lowpass', 600, 200, 0.06, 0.2); tone('sine', 190, 120, 0.06, 0.16); },
  clear: () => { chord([523, 659, 784], 0.22, 0.16, 0.045); hiss('bandpass', 800, 4000, 0.2, 0.14); },
  stack: () => { chord([392, 523, 659, 784, 1047], 0.5, 0.2, 0.055); hiss('bandpass', 400, 6000, 0.5, 0.25); tone('sine', 110, 40, 0.5, 0.45); },
  level: () => chord([659, 880, 1319], 0.2, 0.14, 0.07),
  coming: () => { tone('square', 330, 220, 0.16, 0.07); tone('square', 330, 220, 0.16, 0.07, 0.17); },
  rise: () => { hiss('lowpass', 300, 900, 0.3, 0.5); tone('sawtooth', 60, 95, 0.28, 0.2); },
  cancel: () => { tone('triangle', 880, 1320, 0.14, 0.16); },
  attack: () => tone('sawtooth', 240, 1100, 0.22, 0.08),
  count: () => tone('triangle', 440, 440, 0.14, 0.2),
  go: () => tone('triangle', 880, 880, 0.3, 0.2),
  win: () => chord([392, 523, 659, 784, 1047], 0.6, 0.2, 0.12),
  lose: () => chord([392, 330, 262, 196], 0.5, 0.16, 0.16),
};

export function play(cue: Cue): void {
  if (!volumes.sound || context?.state !== 'running') return;
  CUES[cue]();
}
export function buzz(pattern: number | number[]): void {
  if (volumes.vibration) navigator.vibrate?.(pattern);
}

/** The sound, and on a phone the feel, of what happened on the player's own board. */
export function hear(event: GameEvent): void {
  switch (event.type) {
    case 'move': case 'turn': case 'hold': case 'drop': case 'level': case 'coming': case 'cancel': case 'attack':
      play(event.type);
      if (event.type === 'drop') buzz(12);
      return;
    case 'lock':
      return play('lock');
    case 'clear':
      if (!event.lines) return;
      play(event.lines === 4 || event.empty ? 'stack' : 'clear');
      return buzz(event.lines === 4 ? [30, 40, 60] : 25);
    case 'rise':
      play('rise');
      return buzz(50);
  }
}

/* ---------- Music: an unhurried loop in A minor, eight bars of eight notes. ---------- */

const note = (n: number) => 440 * 2 ** (n / 12);
/** Half tones from A, for the bass of each bar and the three notes over it. */
const BARS: [number, number[]][] = [
  [-24, [0, 3, 7]], [-28, [-4, 0, 3]], [-21, [3, 7, 10]], [-26, [-2, 2, 5]],
  [-24, [0, 3, 7]], [-19, [-7, -4, 0]], [-28, [-4, 0, 3]], [-17, [-5, -1, 2]],
];
const RIFF = [0, 1, 2, 1, 0, 2, 1, 2];
const LEAD: (number | null)[][] = [
  [12, null, null, 10, null, 7, null, null], [8, null, null, 7, null, 3, null, null], [10, null, 7, null, null, 10, null, 14], [12, null, null, null, 9, null, 5, null],
  [12, null, null, 15, null, 12, null, null], [8, null, null, 12, null, 8, null, 5], [7, null, 3, null, null, 8, null, 7], [2, null, null, null, 11, null, 7, null],
];

export function music(on: boolean, speed = 1): void {
  playing = on;
  pace = speed;
  if (!on) {
    clearInterval(timer);
    timer = undefined;
    return;
  }
  timer ??= setInterval(compose, 100);
}
let pace = 1;

/** Writes the next bar shortly before it is due, so a busy page cannot make it stumble. */
function compose(): void {
  if (!playing || !volumes.music || context?.state !== 'running') return;
  if (due < context.currentTime) due = context.currentTime + 0.05;
  if (due > context.currentTime + 0.35) return;
  const eighth = 0.27 / pace;
  const [bass, notes] = BARS[bar % 8];
  // The lead rests every other time round.
  const lead = bar % 16 >= 8 ? LEAD[bar % 8] : [];
  for (let n = 0; n < 8; n++) {
    const at = due + n * eighth;
    if (n % 4 === 0 || n === 3) tone('triangle', note(bass), note(bass), eighth * 1.6, 0.4, 0, tune, at);
    tone('sine', note(notes[RIFF[n]]), note(notes[RIFF[n]]), eighth * 1.8, 0.13, 0, tune, at);
    if (n % 2) hiss('highpass', 7000, 8000, 0.04, 0.07, tune, at);
    if (n % 4 === 0) tone('sine', 110, 45, 0.12, 0.45, 0, tune, at);
    const top = lead[n];
    if (typeof top === 'number') tone('triangle', note(top), note(top), eighth * 2.4, 0.16, 0, tune, at);
  }
  due += eighth * 8;
  bar++;
}
