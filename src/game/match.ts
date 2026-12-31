/** What the game screen sees of any match, and matches played on this device: alone, or against the computer. */
import { Bot } from '../ai/bot';
import { branch, makeRows, newGame, step, targetOf, type Attack, type Game, type GameEvent, type Rows } from '../engine';
import type { Hands } from './hands';
import type { BotLevel, Solo } from './saves';

export interface Player {
  name: string;
  game: Game;
  alive: boolean;
  /** 1 for the winner, once it is known. */
  place: number | null;
  /** Not connected at the moment. */
  away: boolean;
  received: number;
  target: number | null;
}

export type Phase =
  /** `seconds` until it goes on. */
  | { name: 'ready'; seconds: number }
  | { name: 'playing' | 'paused' | 'over' }
  /** Waiting for somebody's connection. */
  | { name: 'waiting'; who: string; seconds: number };

export interface Happened {
  player: number;
  event: GameEvent;
}

export interface Match {
  /** Which of the players is at this device. */
  readonly mine: number;
  readonly players: Player[];
  readonly phase: Phase;
  /** Lets time pass, and tells what happened. */
  frame(ms: number, hands: Hands): Happened[];
  /** Whom to send rows to; null lets the game share them out. */
  pick(target: number | null): void;
  pause?(): void;
  resume?(): void;
}

export const STEP_MS = 1000 / 60;
/** A device that stood still for longer goes on from where it was. */
const LONGEST_FRAME = 250;

export const newPlayer = (name: string, game: Game): Player => ({ name, game, alive: true, place: null, away: false, received: 0, target: null });
export const anySeed = (): number => crypto.getRandomValues(new Int32Array(1))[0];

export type LocalSetup = { mode: Solo; level?: number; goOn?: Game } | { mode: 'versus'; bots: number; botLevel: BotLevel; attack: Attack };

const NAMES = ['Brick', 'Mortar', 'Girder', 'Rivet', 'Plank', 'Slate', 'Cobble'];

export class LocalMatch implements Match {
  readonly mine = 0;
  readonly players: Player[];
  phase: Phase;
  private readonly bots: Bot[] = [];
  private readonly incoming: Rows[][];
  private chance: number;
  private wait: number;
  private rest = 0;

  constructor(setup: LocalSetup, seed = anySeed()) {
    this.chance = branch(seed, 3);
    if (setup.mode === 'versus') {
      const game = () => newGame({ mode: 'versus', attack: setup.attack, seed, level: 1 });
      this.players = [newPlayer('You', game()), ...NAMES.slice(0, setup.bots).map((name) => newPlayer(name, game()))];
      for (let n = 0; n < setup.bots; n++) this.bots.push(new Bot(setup.botLevel, branch(seed, 10 + n)));
    } else {
      this.players = [newPlayer('You', setup.goOn ?? newGame({ mode: setup.mode, attack: 'classic', seed, level: setup.level ?? 1 }))];
    }
    this.incoming = this.players.map(() => []);
    this.wait = 3000;
    this.phase = { name: 'ready', seconds: 3 };
  }

  frame(ms: number, hands: Hands): Happened[] {
    const happened: Happened[] = [];
    if (this.phase.name === 'ready') {
      this.wait -= Math.min(ms, LONGEST_FRAME);
      if (this.wait > 0) this.phase = { name: 'ready', seconds: Math.ceil(this.wait / 1000) };
      else {
        this.phase = { name: 'playing' };
        this.rest = 0;
        hands.settle();
      }
      return happened;
    }
    if (this.phase.name !== 'playing') return happened;
    this.rest += Math.min(ms, LONGEST_FRAME);
    while (this.rest >= STEP_MS && this.phase.name === 'playing') {
      this.rest -= STEP_MS;
      this.stepAll(hands, happened);
    }
    return happened;
  }

  private stepAll(hands: Hands, happened: Happened[]): void {
    this.players.forEach((player, at) => {
      if (!player.alive || this.phase.name !== 'playing') return;
      const commands = at === 0 ? hands.take() : this.bots[at - 1].take(player.game);
      const events = step(player.game, [...this.incoming[at].splice(0), ...commands]);
      for (const event of events) {
        happened.push({ player: at, event });
        if (event.type === 'attack') this.send(at, event.rows);
        if (event.type === 'over') this.out(at);
      }
    });
  }

  private send(from: number, rows: number): void {
    const to = targetOf(this.players, from);
    if (to === null) return;
    const [chance, made] = makeRows(this.chance, rows);
    this.chance = chance;
    this.players[to].received += rows;
    this.incoming[to].push(made);
  }

  private out(at: number): void {
    const { players } = this;
    players[at].alive = false;
    if (players.length === 1) return void (this.phase = { name: 'over' });
    const left = players.filter((player) => player.alive);
    players[at].place = left.length + 1;
    if (left.length === 1) left[0].place = 1;
    // Nobody wants to watch computers play on.
    if (left.length === 1 || at === 0) this.phase = { name: 'over' };
  }

  pick(target: number | null): void {
    this.players[0].target = target;
  }
  pause(): void {
    if (this.phase.name === 'playing' || this.phase.name === 'ready') this.phase = { name: 'paused' };
  }
  resume(): void {
    if (this.phase.name !== 'paused') return;
    this.wait = 3000;
    this.phase = { name: 'ready', seconds: 3 };
  }
}
