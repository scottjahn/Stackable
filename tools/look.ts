/** Takes pictures of a running build at several sizes, to look at: `npm run preview`, then `node tools/look.ts <folder>`. */
import { chromium, type Page } from '@playwright/test';

const [folder = 'test-results', address = 'http://localhost:4173/Stackable/'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome', args: ['--mute-audio'] });

async function shot(name: string, width: number, height: number, settings: object, go: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => console.log(`${name}: ${error}`));
  await page.addInitScript((text) => localStorage.setItem('stackable.settings', text), JSON.stringify(settings));
  await go(page);
  const spill = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('.game') ? document.documentElement.scrollHeight - innerHeight : 0]);
  if (spill.some((n) => n > 0)) console.log(`${name} spills over by ${spill}`);
  await page.screenshot({ path: `${folder}/${name}.png` });
  await context.close();
}
const open = (hash: string) => async (page: Page) => { await page.goto(`${address}#${hash}`); await page.waitForTimeout(400); };
/** Plays a little, badly. */
const playing = (hash: string, seconds: number) => async (page: Page) => {
  await open(hash)(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(3400);
  for (let n = 0; n < seconds; n++) {
    for (let k = 0; k < (n * 3) % 6; k++) await page.keyboard.press(n % 2 ? 'ArrowLeft' : 'ArrowRight');
    if (n < 9) await page.keyboard.press('Space');
    await page.waitForTimeout(900);
  }
};
await Promise.all([
  shot('menu', 360, 640, {}, open('')),
  shot('settings', 412, 1400, {}, open('settings')),
  shot('online', 412, 915, {}, open('online')),
  shot('versus-page', 412, 915, {}, open('versus')),
  shot('marathon-360x560', 360, 560, {}, playing('marathon', 8)),
  shot('two-412x915', 412, 915, { bots: 1, buttons: true }, playing('versus', 14)),
  shot('two-360x560', 360, 560, { bots: 1, buttons: true }, playing('versus', 12)),
  shot('eight-360x740', 360, 740, { bots: 7 }, playing('versus', 14)),
  shot('eight-360x560-buttons', 360, 560, { bots: 7, buttons: true }, playing('versus', 8)),
  shot('eight-1280x720', 1280, 720, { bots: 7 }, playing('versus', 16)),
  shot('two-1280x720', 1280, 720, { bots: 1 }, playing('versus', 16)),
  shot('eight-740x360-buttons', 740, 360, { bots: 7, buttons: true }, playing('versus', 12)),
]);
await browser.close();
