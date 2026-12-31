import { expect, type Page, test } from '@playwright/test';
import type { App, app as store } from '../../src/game/app.ts';

declare const game: App;
declare const app: typeof store;

const open = async (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // `tabs`: the friends meet inside this browser, so the test needs no internet.
  await page.goto('/?debug&tabs&q=low');
  await expect(page.getByRole('heading', { name: /one rule/i })).toBeVisible();
  return errors;
};
const playing = (page: Page) =>
  page.waitForFunction(() => app.get().screen === 'play' && game.play?.o.session.snapshot);
/** Headless browsers do not catch the mouse, so the test says that they did. */
const hold = (page: Page, key: string, ms: number) =>
  page.evaluate(
    async ([k, t]) => {
      game.input.locked = true;
      game.input.down.add(k);
      await new Promise((ok) => setTimeout(ok, t));
      game.input.down.delete(k);
    },
    [key, ms] as const,
  );

test('one player goes down, walks out of the lift and reads the rules', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: /play alone/i }).click();
  await page.getByLabel('Your name').fill('Ada');
  await page.getByRole('button', { name: /night porter/i }).click();
  await page.getByRole('button', { name: /open the doors/i }).click();
  await playing(page);
  await expect(page.getByText('Find fuses for the lift')).toBeVisible();

  const z = () => page.evaluate(() => game.play!.place.z);
  const from = await z();
  // The first frames compile the shaders. A busy machine needs more than one try.
  await expect(async () => {
    await hold(page, 'KeyW', 1000);
    expect(await z()).toBeLessThan(from - 0.4);
  }).toPass();

  await page.keyboard.down('Tab');
  await expect(page.getByText('Instructions for the night shift')).toBeVisible();
  await expect(page.locator('.sheet li')).toHaveCount(4);
  await page.keyboard.up('Tab');
  expect(errors).toEqual([]);
});

test('the lie is named, the lift goes up and the points are counted', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => game.solo(11));
  await playing(page);
  await page.evaluate(() => {
    const world = (game.play!.o.session as unknown as { world: import('@lie/sim').World }).world;
    world.inserted = world.need;
    world.stage = 'ready';
    const panel = world.level.spots.find((s) => s.kind === 'panel')!;
    const me = [...world.players.values()][0]!;
    [me.x, me.z] = panel.front;
    me.moved++;
    world.act(me.id, { type: 'use', what: 'spot', id: panel.id });
    world.act(me.id, { type: 'vote', rule: world.sheet.lie });
  });
  await expect(page.getByRole('heading', { name: 'You got out' })).toBeVisible();
  await expect(page.getByText('Named the lie')).toBeVisible();
  await page.getByRole('button', { name: 'Change clothes' }).click();
  await expect(page.getByText('Level 2').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('two friends meet with a code and see each other walk', async ({ page, context }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: /open a room/i }).click();
  const code = await page.locator('.roomcode').textContent();
  const friend = await context.newPage();
  errors.push(...(await open(friend)));
  await friend.getByRole('button', { name: /join a room/i }).click();
  await friend.getByLabel('Code of the room').fill(code!);
  await friend.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.locator('.crew li:not(.empty)')).toHaveCount(2);

  await page.bringToFront();
  await page.getByRole('button', { name: /open the doors/i }).click();
  await friend.bringToFront();
  await playing(friend);
  await hold(friend, 'KeyW', 2500);
  const id = await friend.evaluate(() => game.play!.o.session.me);
  const z = await friend.evaluate(() => game.play!.place.z);
  await expect
    .poll(() =>
      page.evaluate((i) => game.play!.o.session.snapshot!.players.find((p) => p.id === i)!.z, id),
    )
    .toBeCloseTo(z, 0);
  await page.close({ runBeforeUnload: true });
  // Which message comes depends on whether the goodbye was quicker than the end of the line.
  await expect(friend.getByText(/host left|connection to the host is lost/i)).toBeVisible();
  expect(errors).toEqual([]);
});
