/**
 * Takes the pictures that phones show while they offer to install the game: `npm run build`, then `npm run pictures`.
 * The computer player is at the keys. It plays the same pieces along here, and types what it would do.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { preview } from 'vite';
import { bestPlaces } from '../src/ai/bot';
import { newGame, startX, step, type Command } from '../src/engine';

const SEED = 20;
const KEYS: Partial<Record<Command, string>> = { left: 'ArrowLeft', right: 'ArrowRight', clockwise: 'ArrowUp', counter: 'KeyZ', hold: 'KeyC', hard: 'Space' };
mkdirSync('public/screenshots', { recursive: true });
const server = await preview({ base: './', preview: { port: 4190 }, logLevel: 'error' });
const address = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome', args: ['--mute-audio'] });

async function play(page: Page, mode: 'marathon' | 'versus', pieces: number): Promise<void> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.locator('.count').waitFor({ state: 'visible' });
  await page.locator('.count').waitFor({ state: 'hidden' });
  const game = newGame({ mode, attack: 'classic', seed: SEED, level: 1 });
  for (let n = 0; n < pieces; n++) {
    const [best] = bestPlaces(game, true, 1);
    if (!best) break;
    const piece = best.hold ? (game.hold ?? game.next[0]) : game.falling!.piece;
    const by = best.x - startX(piece);
    const commands: Command[] = [...(best.hold ? ['hold' as const] : []), ...Array<Command>(best.turn === 3 ? 1 : best.turn).fill(best.turn === 3 ? 'counter' : 'clockwise'), ...Array<Command>(Math.abs(by)).fill(by < 0 ? 'left' : 'right'), 'hard'];
    step(game, commands);
    for (const command of commands) await page.keyboard.press(KEYS[command]!);
    await page.waitForTimeout(mode === 'versus' ? 280 : 60);
  }
  await page.waitForTimeout(700);
}
async function picture(name: string, wide: boolean, settings: object, hash: string, go: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext(wide ? { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 } : { viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(([text, seed]) => {
    localStorage.setItem('stackable.settings', text as string);
    crypto.getRandomValues = (list) => { (list as unknown as Int32Array)[0] = seed as number; return list; };
  }, [JSON.stringify(settings), SEED]);
  await page.goto(`${address}#${hash}`);
  await go(page);
  await page.screenshot({ path: `public/screenshots/${name}.jpg`, quality: 85 });
  await context.close();
}
await Promise.all([
  picture('menu', false, {}, '', (page) => page.waitForTimeout(300)),
  picture('marathon', false, {}, 'marathon', (page) => play(page, 'marathon', 33)),
  picture('match', false, { bots: 1 }, 'versus', (page) => play(page, 'versus', 26)),
  picture('party-wide', true, { bots: 7 }, 'versus', (page) => play(page, 'versus', 26)),
]);
await browser.close();
await server.close();
