/** Repeatable chance in whole numbers. The state is a number that lives in the game. */

/** One step of mulberry32: the next state, and a number from 0 up to but not including `below`. */
export function roll(state: number, below: number): [state: number, value: number] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [next, ((t ^ (t >>> 14)) >>> 0) % below];
}

/** Another state made from one, so that two kinds of chance in a game never disturb each other. */
export const branch = (seed: number, name: number): number => Math.imul(seed ^ Math.imul(name, 0x9e3779b1), 0x85ebca6b) | 0;
