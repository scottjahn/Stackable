import { expect, test, type Browser, type Page } from '@playwright/test';

const SERVER = 'http://localhost:4184/';
const fact = (page: Page, name: string) => page.locator(`[data-fact=${name}]`);

async function startMarathon(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Marathon' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('3', { exact: true })).toBeVisible();
  await expect(page.locator('.count')).toBeHidden();
}

test('opens, plays, and plays offline as an app of its own', async ({ page, context, baseURL }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  const devtools = await context.newCDPSession(page);
  expect((await devtools.send('Page.getAppManifest')).errors).toEqual([]);
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
  // Test windows count as private ones, which is the only thing that may stand in the way.
  expect(installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);
  expect((await devtools.send('Page.getAppId')).appId).toBe(baseURL);

  await context.setOffline(true);
  await page.reload();
  await startMarathon(page);
  for (let n = 0; n < 3; n++) await page.keyboard.press('Space');
  await expect(fact(page, 'score')).not.toHaveText('0');
  expect(problems).toEqual([]);
});

test('pauses, and goes on later with the same game', async ({ page }) => {
  await page.goto('./');
  await startMarathon(page);
  await page.keyboard.press('Space');
  await expect(fact(page, 'score')).not.toHaveText('0');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const score = await fact(page, 'score').textContent();
  await page.reload();
  await expect(fact(page, 'score')).toHaveText(score!);
  await page.goBack();
  await page.goto('./#');
  await expect(page.getByRole('link', { name: /Go on with your Marathon/ })).toContainText(`${score} points`);
});

test('a game ends, and its result is kept', async ({ page }) => {
  await page.goto('./#marathon');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.count')).toBeVisible();
  await expect(page.locator('.count')).toBeHidden();
  const end = page.getByRole('dialog', { name: 'The end' });
  for (let n = 0; n < 40 && !(await end.isVisible()); n++) await page.keyboard.press('Space');
  await expect(end).toContainText('Your best so far!');
  await end.getByRole('link').click();
  await expect(page.locator('.bests li')).toHaveCount(1);
});

test('losing to the computer tells the place', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stackable.settings', JSON.stringify({ bots: 2 })));
  await page.goto('./#versus');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.count')).toBeVisible();
  await expect(page.locator('.count')).toBeHidden();
  const end = page.getByRole('dialog', { name: 'The end' });
  for (let n = 0; n < 40 && !(await end.isVisible()); n++) await page.keyboard.press('Space');
  await expect(end).toContainText('3rd place');
});

test('gestures move, turn, hold and drop', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'by touch only');
  await page.goto('./');
  await startMarathon(page);
  const touch = await page.context().newCDPSession(page);
  const swipe = async (points: [number, number][], wait = 16) => {
    const at = ([x, y]: [number, number]) => [{ x, y }];
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(points[0]) });
    for (const point of points.slice(1)) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(point) });
      await page.waitForTimeout(wait);
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const picture = () => page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.toDataURL()));
  // Hold shows a piece in the box that was empty.
  const [empty] = await picture();
  await swipe([[200, 500], [200, 440], [200, 370], [200, 300]]);
  await expect.poll(async () => (await picture())[0]).not.toBe(empty);
  // A flick down drops: many points at once.
  await swipe([[200, 300], [200, 370], [200, 450], [200, 540]]);
  await expect.poll(async () => Number(await fact(page, 'score').textContent())).toBeGreaterThan(20);
  await swipe([[200, 400], [170, 400], [130, 400], [90, 400]], 40);
  await page.touchscreen.tap(200, 400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('nothing scrolls or is cut off in a match for eight', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('stackable.settings', JSON.stringify({ bots: 7, buttons: true })));
  await page.goto('./#versus');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.rival')).toHaveCount(7);
  for (const [width, height] of [[360, 560], [412, 915], [740, 360], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const outside = await page.evaluate(() => [...document.querySelectorAll('.game canvas, .game button, .game dd')].filter((e) => {
      const { left, top, right, bottom } = e.getBoundingClientRect();
      return left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1;
    }).map((e) => `${e.tagName} ${e.className} ${JSON.stringify(e.getBoundingClientRect())}`));
    expect(outside, `${width}x${height}`).toEqual([]);
    const covered = await page.evaluate(() => {
      const board = document.querySelector('.board')!.getBoundingClientRect();
      return [...document.querySelectorAll('.buttons button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < board.right && b.right > board.left && b.top < board.bottom && b.bottom > board.top; }).length;
    });
    expect(covered, `${width}x${height}`).toBe(0);
  }
});

const another = async (browser: Browser, address: string) => (await (await browser.newContext({ viewport: { width: 412, height: 915 } })).newPage()).goto(address).then((answer) => answer!.frame().page());

test('online: the server is typed in once, and a friend needs only the link', async ({ page, browser, baseURL }) => {
  await page.goto('./#online');
  await page.getByLabel('Server address').fill('localhost:4184');
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByLabel('Your name').fill('Ann');
  // It is remembered.
  await page.reload();
  await expect(page.getByLabel('Your name')).toHaveValue('Ann');
  await page.getByRole('button', { name: 'Invite a friend' }).click();
  const code = (await page.locator('.code').textContent())!;
  expect(code).toMatch(/^[A-Z2-9]{6}$/);

  const friend = await another(browser, `${baseURL}#join/${code}/${encodeURIComponent('http://localhost:4184')}`);
  await friend.getByLabel('Your name').fill('Ben');
  await friend.getByRole('button', { name: 'Join' }).click();
  await expect(page.locator('.rival')).toHaveText('Ben');
  await expect(friend.locator('.rival')).toHaveText('Ann');
  await expect(friend.locator('.count')).toBeHidden();

  // Ben closes the page and comes back.
  await friend.reload();
  await expect(page.getByText('Waiting for Ben').or(page.locator('.count'))).toBeVisible();
  await expect(friend.locator('.board')).toBeVisible();
  await expect(friend.locator('.count')).toBeVisible();
  await expect(friend.locator('.count')).toBeHidden();

  const lost = friend.getByRole('dialog', { name: 'The end' });
  for (let n = 0; n < 60 && !(await lost.isVisible()); n++) await friend.keyboard.press('Space', { delay: 20 });
  await expect(lost).toContainText('Ann wins');
  const won = page.getByRole('dialog', { name: 'The end' });
  await expect(won).toContainText('You win!');
  await won.getByRole('button', { name: 'Play again' }).click();
  await expect(lost).toContainText('Ann wants to play again!');
  await lost.getByRole('button', { name: 'Play again' }).click();
  await expect(page.locator('.count')).toBeVisible();
  await friend.context().close();
});

test('online: three friends on the pages of the server itself', async ({ browser }) => {
  const host = await another(browser, `${SERVER}#online`);
  await host.getByRole('button', { name: 'More' }).click();
  await host.getByRole('button', { name: 'Invite friends' }).click();
  const code = (await host.locator('.code').textContent())!;
  const others = await Promise.all([1, 2].map(() => another(browser, `${SERVER}#join/${code}`)));
  await others[0].getByRole('button', { name: 'Join' }).click();
  await expect(host.locator('.guests li')).toHaveCount(2);
  await expect(host.getByRole('button', { name: 'Start with 2 players' })).toBeVisible();
  await others[1].getByRole('button', { name: 'Join' }).click();
  // Full, so it begins by itself.
  await expect(host.locator('.rival')).toHaveCount(2);
  await expect(host.locator('.count')).toBeHidden();
  await host.getByRole('button', { name: 'Send blocks to Player 3' }).click();
  await expect(host.getByRole('button', { name: 'Send blocks to Player 3' })).toHaveAttribute('aria-pressed', 'true');
  const lose = async (page: Page, end: string) => {
    const dialog = page.getByRole('dialog', { name: end });
    for (let n = 0; n < 60 && !(await dialog.isVisible()); n++) await page.keyboard.press('Space', { delay: 20 });
    return dialog;
  };
  const third = await lose(others[1], 'You are out');
  await expect(third).toContainText('3rd place');
  await expect(host.locator('.rival.out')).toHaveText('#3');
  await expect(await lose(others[0], 'The end')).toContainText('2nd place');
  await expect(host.getByRole('dialog', { name: 'The end' })).toContainText('You win!');
  await expect(third).toBeHidden();
  await expect(others[1].getByRole('dialog', { name: 'The end' })).toContainText('3rd place');
  for (const one of [host, ...others]) await one.context().close();
});
