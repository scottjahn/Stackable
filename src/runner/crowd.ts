/**
 * Whole matches against a running server of the same version, many at once: `npm run crowd -- --server localhost:8080 --games 10`.
 * They have 2 to 8 players, of whom one plays well and the others give up after a while, so it takes under a minute.
 * `--join ABC234` instead brings one computer player into a match that you made in a browser; `--level easy` picks how good.
 */
import { setMaxListeners } from 'node:events';
import { Bot } from '../ai/bot';
import { printOf, type Command, type Game } from '../engine';
import type { Hands } from '../game/hands';
import { openSession, type Session } from '../game/online/session';
import type { BotLevel } from '../game/saves';

const option = (name: string, usual: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? usual : process.argv[at + 1];
};
const server = `http://${option('server', 'localhost:8080')}/`;
const games = Number(option('games', '10'));
// The session is made for a page. It only listens there.
const page = { window: new EventTarget(), document: Object.assign(new EventTarget(), { visibilityState: 'visible' }) };
setMaxListeners(0, page.window, page.document);
Object.assign(globalThis, page);

const { build, version } = (await (await fetch(`${server}api/hello`)).json()) as { build: string; version: string };

function player(take: (game: Game) => Command[]): { session: Session; stop(): void } {
  const session = openSession({ server, build, storage: null });
  const hands = { take: () => { const match = session.getSnapshot().match!; return take(match.players[match.mine].game); }, settle: () => {} } as unknown as Hands;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    session.getSnapshot().match?.frame(now - last, hands);
    last = now;
  }, 16);
  session.open();
  return { session, stop: () => { clearInterval(timer); session.leave(); setTimeout(() => session.close(), 300); } };
}
async function until(what: string, done: () => boolean, seconds: number): Promise<void> {
  const end = Date.now() + seconds * 1000;
  while (!done()) {
    if (Date.now() > end) throw new Error(`Waited ${seconds} s for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
const now = ({ session }: { session: Session }) => session.getSnapshot();

const invited = option('join', '');
if (invited) {
  const bot = new Bot(option('level', 'normal') as BotLevel, Date.now() | 0);
  const one = player((game) => bot.take(game));
  await until('the server', () => now(one).link === 'on', 10);
  one.session.join(invited, 'Robot');
  await until('a seat', () => now(one).room !== null || now(one).notice !== '', 10);
  if (!now(one).room) throw new Error(now(one).notice);
  let ended = 0;
  setInterval(() => {
    const { match, room } = now(one);
    if (!room) process.exit(0);
    if (match?.phase.name === 'over' && ended !== match.number) {
      ended = match.number;
      console.log(`Match ${ended}: ${match.players.map(({ name, place }) => `${place}. ${name}`).join(', ')}`);
      setTimeout(() => one.session.ready(), 1500);
    }
  }, 200);
} else {
  const sizes = Array.from({ length: games }, (_, n) => (n % 3 === 2 ? 8 : n % 3 === 1 ? 4 : 2));
  const lines = await Promise.all(sizes.map(async (size, g) => {
    // Not all in the same moment.
    await new Promise((resolve) => setTimeout(resolve, g * 100));
    const all = Array.from({ length: size }, (_, n) => {
      const bot = new Bot(n ? 'normal' : 'hard', g * 10 + n);
      const enough = (8 + ((n * 5 + g * 3) % 17)) * 60;
      return player((game) => (n && game.step > enough ? ['hard'] : bot.take(game)));
    });
    await until('the server', () => all.every((one) => now(one).link === 'on'), 10);
    all[0].session.create('P0', size, g % 2 ? 'modern' : 'classic', option('key', ''));
    await until('a room', () => now(all[0]).room !== null, 10);
    const { code } = now(all[0]).room!;
    for (const [n, one] of all.entries()) if (n) one.session.join(code, `P${n}`);
    await until('the end of a match', () => all.every((one) => now(one).match?.phase.name === 'over'), 90);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const seen = all.map((one) => now(one).match!.players.map(({ place }) => place).join());
    if (new Set(seen).size > 1) throw new Error(`Players of ${code} saw different ends: ${[...new Set(seen)].join(' and ')}`);
    // Everybody has the same picture of whoever was out first.
    const first = now(all[0]).match!.players.findIndex(({ place }) => place === size);
    if (new Set(all.map((one) => printOf(now(one).match!.players[first].game))).size > 1) throw new Error(`Players of ${code} saw different boards`);
    all.forEach((one) => one.stop());
    return size;
  }));
  console.log(`${games} matches with ${lines.reduce((a, b) => a + b, 0)} players on ${server} (version ${version}), and everybody saw the same`);
  setTimeout(() => process.exit(0), 500);
}
