/**
 * Computer against computer, to see how strong the levels are: `npm run bots`, with `--games 20` or another number.
 * `--attack classic` and `--attack modern` do half each, so two can run side by side.
 */
import { Bot } from '../ai/bot';
import { branch, makeRows, newGame, step, targetOf, type Attack, type Rows } from '../engine';
import { newPlayer } from '../game/match';
import type { BotLevel } from '../game/saves';

const option = (name: string, usual: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? usual : process.argv[at + 1];
};
const games = Number(option('games', '12'));

function play(levels: BotLevel[], seed: number, attack: Attack) {
  const players = levels.map((level) => newPlayer(level, newGame({ mode: 'versus', attack, seed, level: 1 })));
  const bots = levels.map((level, n) => new Bot(level, branch(seed, 10 + n)));
  const incoming: Rows[][] = levels.map(() => []);
  let chance = branch(seed, 3);
  let steps = 0;
  while (players.filter((p) => p.alive).length > 1) {
    steps++;
    players.forEach((player, n) => {
      if (!player.alive) return;
      for (const event of step(player.game, [...incoming[n].splice(0), ...bots[n].take(player.game)])) {
        if (event.type === 'over') player.alive = false;
        const to = event.type === 'attack' ? targetOf(players, n) : null;
        if (event.type !== 'attack' || to === null) continue;
        const [next, made] = makeRows(chance, event.rows);
        chance = next;
        players[to].received += event.rows;
        incoming[to].push(made);
      }
    });
  }
  return { winner: players.findIndex((p) => p.alive), steps, players };
}

for (const attack of option('attack', 'classic modern').split(' ') as Attack[]) {
  for (const levels of [['easy', 'normal'], ['normal', 'hard'], ['easy', 'easy'], ['normal', 'normal'], ['hard', 'hard'], ['easy', 'easy', 'normal', 'normal', 'normal', 'normal', 'hard', 'hard']] as BotLevel[][]) {
    const wins: Record<string, number> = {};
    let steps = 0;
    let longest = 0;
    const stacks: Record<string, number[]> = {};
    for (let seed = 1; seed <= games; seed++) {
      const result = play(levels, seed, attack);
      wins[levels[result.winner]] = (wins[levels[result.winner]] ?? 0) + 1;
      steps += result.steps;
      longest = Math.max(longest, result.steps);
      result.players.forEach(({ game }, n) => (stacks[levels[n]] ??= []).push((game.stacks * 3600) / game.step));
    }
    const mean = (list: number[]) => (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1);
    console.log(`${attack.padEnd(8)}${levels.join(' ').slice(0, 34).padEnd(36)}wins ${JSON.stringify(wins)}  mean ${(steps / games / 60).toFixed(0)} s, longest ${(longest / 60).toFixed(0)} s; fours a minute ${Object.entries(stacks).map(([k, v]) => `${k} ${mean(v)}`).join(', ')}`);
  }
}
