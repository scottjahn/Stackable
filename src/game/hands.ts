/** What the player's hands do, from keys, touch and gamepad alike, as commands for each step. */
import type { Command } from '../engine';

const STEP_MS = 1000 / 60;

export class Hands {
  private queue: Command[] = [];
  private held: ('left' | 'right')[] = [];
  /** Steps until the held key moves the piece again. */
  private wait = 0;
  private soft = false;

  constructor(public delay: number, public repeat: number) {}

  /** A key that stays down until `release`. */
  press(key: 'left' | 'right' | 'soft'): void {
    if (key === 'soft') {
      if (!this.soft) this.queue.push('softOn');
      this.soft = true;
      return;
    }
    if (this.held.includes(key)) return;
    // The newest key counts. Letting go of it goes on with the other one.
    this.held.push(key);
    this.queue.push(key);
    this.wait = Math.round(this.delay / STEP_MS);
  }

  release(key: 'left' | 'right' | 'soft'): void {
    if (key === 'soft') {
      if (this.soft) this.queue.push('softOff');
      this.soft = false;
      return;
    }
    const newest = this.held.at(-1) === key;
    this.held = this.held.filter((other) => other !== key);
    if (newest) this.wait = Math.round(this.delay / STEP_MS);
  }

  /** Something that happens once. */
  tap(command: Command): void {
    this.queue.push(command);
  }

  letGo(): void {
    this.release('left');
    this.release('right');
    this.release('soft');
  }

  /** Forgets what was asked for while nothing could move. Keys that are still down keep counting. */
  settle(): void {
    this.queue = [this.soft ? 'softOn' : 'softOff'];
  }

  /** The commands for the next step. */
  take(): Command[] {
    const commands = this.queue;
    this.queue = [];
    const key = this.held.at(-1);
    if (key && --this.wait < 0) {
      const steps = this.repeat / STEP_MS;
      // Faster than once a step means more than one move, and 0 means all the way.
      const moves = steps < 0.1 ? 10 : Math.max(1, Math.round(1 / steps));
      for (let n = 0; n < moves; n++) commands.push(key);
      this.wait = Math.max(0, Math.round(steps) - 1);
    }
    return commands;
  }
}
