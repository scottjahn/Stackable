/** Draws the app icons: `npm run icons`. Needs Chrome; `BROWSER_CHANNEL=msedge` uses Edge. `public/favicon.svg` is drawn by hand after them. */
import { chromium } from '@playwright/test';

/** A T on three squares, each square 1 wide, from the upper left. */
const T = [[1, 0], [0, 1], [1, 1], [2, 1]];
const FLOOR = [[0, 2], [1, 2], [2, 2]];
const square = ([x, y]: number[], [main, light, dark]: string[], size: number, at: number) => {
  const [left, top] = [at + x * size, at + y * size];
  return `<rect x="${left + 2}" y="${top + 2}" width="${size - 4}" height="${size - 4}" rx="${size * 0.14}" fill="${dark}"/><rect x="${left + 2}" y="${top + 2}" width="${size - 4}" height="${size * 0.86}" rx="${size * 0.14}" fill="${light}"/><rect x="${left + size * 0.09}" y="${top + size * 0.13}" width="${size * 0.82}" height="${size * 0.72}" rx="${size * 0.09}" fill="${main}"/>`;
};
function icon(room: number, round: number): string {
  const size = (512 * room) / 3;
  const at = (512 - size * 3) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="b" y2="1" x2="0"><stop stop-color="#43367e"/><stop offset="1" stop-color="#1d1838"/></linearGradient></defs>
    <rect width="512" height="512" rx="${512 * round}" fill="url(#b)"/>${T.map((c) => square(c, ['#b06cf0', '#dcb4ff', '#7030ac'], size, at)).join('')}${FLOOR.map((c) => square(c, ['#ffc83d', '#ffea9c', '#b8850c'], size, at)).join('')}</svg>`;
}
/** Android paints this one in the colours of the phone, so only its shape counts. */
const PLAIN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="#fff">${[...T, ...FLOOR].map(([x, y]) => `<rect x="${112 + x * 98}" y="${112 + y * 98}" width="90" height="90" rx="14"/>`).join('')}</g></svg>`;

const PICTURES: [file: string, size: number, svg: string][] = [
  ['icon-192.png', 192, icon(0.76, 0.19)], ['icon-512.png', 512, icon(0.76, 0.19)], ['maskable-192.png', 192, icon(0.56, 0)], ['maskable-512.png', 512, icon(0.56, 0)],
  ['apple-touch-icon.png', 180, icon(0.7, 0)], ['monochrome-512.png', 512, PLAIN],
];
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
const page = await browser.newPage();
for (const [file, size, svg] of PICTURES) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
}
await browser.close();
