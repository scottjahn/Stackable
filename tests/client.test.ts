/** Everything on this device that is not a rule and not a screen. */
import { describe, expect, it } from 'vitest';
import { bestPlaces, Bot } from '../src/ai/bot';
import { newGame, step, WIDTH } from '../src/engine';
import { Hands } from '../src/game/hands';
import { LocalMatch, STEP_MS } from '../src/game/match';
import { inviteLink, readServer } from '../src/game/online/server';
import { addBest, loadBests, loadPaused, loadSettings, saveBests, savePaused, saveSettings, USUAL } from '../src/game/saves';
import { layoutFor } from '../src/ui/layout';
import { nth, time } from '../src/ui/words';
import { memory } from './memory';

describe('hands', () => {
  it('move at once, wait, then repeat', () => {
    const hands = new Hands(100, 50);
    hands.press('left');
    const moves = Array.from({ length: 16 }, () => hands.take().length);
    expect(moves).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    hands.release('left');
    expect(hands.take()).toEqual([]);
  });

  it('follow the newest key and go back to the older one', () => {
    const hands = new Hands(50, 0);
    hands.press('left');
    hands.press('right');
    expect(hands.take()).toEqual(['left', 'right']);
    hands.release('right');
    for (let n = 0; n < 3; n++) hands.take();
    expect(hands.take()).toEqual(Array(10).fill('left'));
  });

  it('forget taps from a countdown, but not a key that is still down', () => {
    const hands = new Hands(50, 50);
    hands.press('soft');
    hands.tap('hard');
    hands.settle();
    expect(hands.take()).toEqual(['softOn']);
    hands.letGo();
    expect(hands.take()).toEqual(['softOff']);
  });
});

describe('saves', () => {
  it('come back as they were, and survive rubbish', () => {
    const storage = memory();
    const settings = { ...structuredClone(USUAL), sound: 0.1, repeat: 0, bots: 7 };
    saveSettings(settings, storage);
    expect(loadSettings(storage)).toEqual(settings);
    expect(loadSettings(memory({ 'stackable.settings': '{"sound":9,"keys":{"left":[1]},"bots":"x","botLevel":"god"}' }))).toEqual(USUAL);
    for (const text of ['', '[]', 'null', '{"marathon":[null,{"value":"1"}],"wins":3}']) {
      expect(loadBests(memory({ 'stackable.bests': text })).marathon).toEqual([]);
      expect(loadPaused(memory({ 'stackable.paused': text }))).toBeNull();
    }
    expect(loadSettings(null)).toEqual(USUAL);
  });

  it('keep the five best, the fastest first for a sprint', () => {
    const storage = memory();
    const bests = loadBests(storage);
    const game = newGame({ mode: 'marathon', attack: 'classic', seed: 1, level: 1 });
    const places = [50, 90, 10, 70, 60, 5, 100].map((score, when) => addBest(bests, { ...game, score, over: 'out' }, when));
    expect(places).toEqual([1, 1, 3, 2, 3, null, 1]);
    const sprint = { ...game, setup: { ...game.setup, mode: 'sprint' as const } };
    expect(addBest(bests, { ...sprint, step: 4000, over: 'out' }, 1)).toBeNull();
    addBest(bests, { ...sprint, step: 4000, over: 'done' }, 1);
    expect(addBest(bests, { ...sprint, step: 3000, over: 'done' }, 2)).toBe(1);
    saveBests(bests, storage);
    expect(loadBests(storage)).toEqual(bests);
  });

  it('go on with a game that was interrupted', () => {
    const storage = memory();
    const game = newGame({ mode: 'ultra', attack: 'classic', seed: 5, level: 1 });
    for (let n = 0; n < 400; n++) step(game, n % 90 === 0 ? ['hard'] : []);
    savePaused(game, storage);
    expect(loadPaused(storage)).toEqual(game);
    savePaused(null, storage);
    expect(loadPaused(storage)).toBeNull();
  });
});

describe('a match on this device', () => {
  const run = (match: LocalMatch, seconds: number, hands = new Hands(150, 33)) => Array.from({ length: seconds * 60 }, () => match.frame(STEP_MS + 0.001, hands)).flat();

  it('counts down, plays, and stops for a pause', () => {
    const match = new LocalMatch({ mode: 'marathon' }, 1);
    run(match, 2);
    expect(match.phase).toEqual({ name: 'ready', seconds: 1 });
    expect(match.players[0].game.step).toBe(0);
    run(match, 2);
    expect(match.phase.name).toBe('playing');
    match.pause();
    const { step } = match.players[0].game;
    run(match, 2);
    expect(match.players[0].game.step).toBe(step);
    match.resume();
    run(match, 4);
    expect(match.players[0].game.step).toBeGreaterThan(step);
  });

  it('sends rows to someone else and gives everybody a place', () => {
    const match = new LocalMatch({ mode: 'versus', bots: 7, botLevel: 'hard', attack: 'classic' }, 3);
    const happened = run(match, 60);
    const sent = happened.filter(({ event }) => event.type === 'attack').length;
    expect(sent).toBeGreaterThan(3);
    expect(match.players.reduce((sum, { received }) => sum + received, 0)).toBe(match.players.reduce((sum, { game }) => sum + game.sent, 0));
    // Nobody at the keys.
    expect(match.phase.name).toBe('over');
    expect(match.players[0].place).toBeGreaterThan(1);
  });
});

describe('the computer', () => {
  it('fills a gap for four lines when it can', () => {
    const game = newGame({ mode: 'versus', attack: 'classic', seed: 1, level: 1 });
    for (let y = 0; y < 4; y++) for (let x = 0; x < 9; x++) game.board[y * WIDTH + x] = 1;
    game.falling = { piece: 0, turn: 0, x: 3, y: 18 };
    const [best] = bestPlaces(game, false, 1);
    expect(best.hold).toBe(false);
    expect([best.turn % 2, best.x + (best.turn === 1 ? 2 : 1)]).toEqual([1, 9]);
  });

  it('plays the same every time, for minutes', () => {
    const play = () => {
      const game = newGame({ mode: 'marathon', attack: 'classic', seed: 9, level: 1 });
      const bot = new Bot('normal', 4);
      for (let n = 0; n < 7200 && !game.over; n++) step(game, bot.take(game));
      return game;
    };
    const one = play();
    expect(one.over).toBeNull();
    expect(one.stacks).toBeGreaterThan(1);
    expect(play()).toEqual(one);
  });
});

describe('the screen', () => {
  it('fits every window with every number of players', () => {
    for (const [width, height] of [[360, 560], [360, 640], [412, 915], [320, 480], [740, 360], [915, 412], [667, 375], [768, 1024], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080], [600, 600]]) {
      for (let others = 0; others <= 7; others++) {
        for (const buttons of [false, true]) {
          const name = `${width}x${height}, ${others} others${buttons ? ', buttons' : ''}`;
          const layout = layoutFor(width, height, others, buttons);
          const { cell, side, left, meter, rivals } = layout;
          expect(cell, name).toBeGreaterThanOrEqual(height < 500 ? 14 : 17);
          let wide = left + side + cell * 10 + meter + 12;
          let tall = cell * 20 + (layout.wide ? 0 : layout.buttons);
          if (rivals) {
            const rows = Math.ceil(others / rivals.columns);
            const [w, h] = [rivals.columns * (rivals.cell * 10 + 6), rows * (rivals.cell * 20 + 16 + 4)];
            expect(rivals.cell, name).toBeGreaterThanOrEqual(1.5);
            if (rivals.where === 'right') { wide += w + 6; expect(h, name).toBeLessThanOrEqual(height); }
            if (rivals.where === 'top') { tall += h; expect(w, name).toBeLessThanOrEqual(width); }
            if (rivals.where === 'left') { expect(w, name).toBeLessThanOrEqual(side + 7); expect(h + side * 0.6 + 120, name).toBeLessThanOrEqual(cell * 20 + 12); }
          }
          expect(wide, name).toBeLessThanOrEqual(width);
          expect(tall, name).toBeLessThanOrEqual(height);
        }
      }
    }
  });

  it('writes times and places', () => {
    expect([time(3599), time(4000, true), time(0)]).toEqual(['0:59', '1:06.66', '0:00']);
    expect([1, 2, 3, 4, 8, 11, 21].map(nth)).toEqual(['1st', '2nd', '3rd', '4th', '8th', '11th', '21st']);
  });
});

describe('addresses', () => {
  it('are read as people type them', () => {
    expect(readServer('stack.example.com')).toBe('https://stack.example.com/');
    expect(readServer(' https://stack.example.com/ ')).toBe('https://stack.example.com/');
    expect(readServer('192.168.1.5:8080')).toBe('http://192.168.1.5:8080/');
    for (const bad of ['', '  ', 'ftp://x', 'java script']) expect(readServer(bad)).toBeNull();
  });

  it('are in an invitation from a copy that lives elsewhere', () => {
    expect(inviteLink('https://s.example.com/', 'ABC234', 'https://s.example.com/')).toBe('https://s.example.com/#join/ABC234');
    const link = inviteLink('https://s.example.com/', 'ABC234', 'https://me.github.io/Stackable/');
    expect(link).toBe('https://me.github.io/Stackable/#join/ABC234/s.example.com');
    const home = inviteLink('http://192.168.1.5:8080/', 'ABC234', 'https://me.github.io/Stackable/');
    expect(readServer(decodeURIComponent(home.split('#')[1].split('/')[2]))).toBe('http://192.168.1.5:8080/');
  });
});
