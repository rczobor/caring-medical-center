import { expect, test, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { formatHuf } from '../src/lib/format';

test('"from" prices count exams, not add-ons like an extra X-ray image', async ({ page }) => {
  // Read from the price list, so editing a price doesn't break the test.
  const prices: { category: string; huf: number; extra?: boolean }[] = parse(readFileSync('src/content/prices.yaml', 'utf8'));
  const exams = prices.filter((p) => p.category === 'rtg' && !p.extra).map((p) => p.huf);

  await page.goto('/');
  const xray = page.locator('#diagnosztika li', { has: page.getByRole('link', { name: 'Röntgenvizsgálatok' }) });
  await expect(xray).toContainText(`${formatHuf(Math.min(...exams), 'hu')}-tól`);
});

// The desktop light box: the photo beside the list follows the row under the pointer.
test('hovering a Diagnosztika row shows its photo beside the list', async ({ page }) => {
  await page.goto('/');
  const plates = page.locator('#diagnosztika [data-plate]');
  await expect(plates.nth(0)).toHaveCSS('opacity', '1');
  await page.locator('#diagnosztika li').nth(2).hover();
  await expect(plates.nth(2)).toHaveCSS('opacity', '1');
  await expect(plates.nth(0)).toHaveCSS('opacity', '0');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // Phones get the whole Diagnostics section too.
  test('the diagnostics section is there, with all five services', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Diagnosztika', level: 2, exact: true })).toBeVisible();
    await expect(page.locator('#diagnosztika li')).toHaveCount(5);
    for (const name of ['MRI vizsgálatok', 'Röntgenvizsgálatok', 'Laborvizsgálatok', 'Ultrahang']) {
      await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    }
  });
});

// On a page without a module script, parsing can finish before the stylesheet arrives. If the
// opt-in lived only in the stylesheet, Chrome dropped the transition (it did on /ultrahang).
// It is a race: without the fix this failed 5 of 8 runs, so one pass proves little.
test('opening a service from its card animates on a slow connection', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 120, downloadThroughput: 1.5e6, uploadThroughput: 1e6 });
  await page.addInitScript(() => {
    addEventListener('pagereveal', (e) => sessionStorage.setItem('transition', String(e.viewTransition !== null)));
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Ultrahang', exact: true }).click();
  await expect(page).toHaveURL(/\/ultrahang$/);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('transition'))).toBe('true');
});

// A clinic card shows its page's photo under the same transition name, so opening the clinic
// moves the photo into the page's hero instead of fading one photo into another.
test("each clinic card's photo moves into its page", async ({ page }) => {
  const transitionName = (img: Locator) => img.evaluate((el) => getComputedStyle(el).viewTransitionName);
  await page.goto('/');
  const cards = await page.locator('li[data-clinic]:has(h3)').all();
  expect(cards).toHaveLength(3);
  const clinics = [];
  for (const card of cards) {
    const href = await card.getByRole('heading').getByRole('link').getAttribute('href');
    clinics.push({ href: href!, name: await transitionName(card.getByRole('img')) });
  }
  for (const { href, name } of clinics) {
    expect(name).toMatch(/^photo-/);
    await page.goto(href);
    expect(await transitionName(page.getByRole('main').getByRole('img').first())).toBe(name);
  }
});

// Photos on home are rectangles: a round crop reads as a template avatar, not a lit panel.
for (const width of [390, 1280]) {
  test(`no photo on the home page is cropped to a circle at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const round = await page.locator('main img').evaluateAll((imgs) =>
      imgs
        .filter((img) => {
          const { width: w, height: h } = img.getBoundingClientRect();
          return w > 0 && parseFloat(getComputedStyle(img).borderTopLeftRadius) >= Math.min(w, h) / 2 - 1;
        })
        .map((img) => img.getAttribute('src')),
    );
    expect(round).toEqual([]);
  });
}

test('the first complaint fits on a phone’s first screen with and without decorations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const season of ['christmas', 'off']) {
    await page.goto(`/?season=${season}`);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('#panaszok li').first()).toBeInViewport({ ratio: 1 });
  }
});

test('the menu and booking button fit at the narrowest phone and desktop widths', async ({ page }) => {
  for (const route of ['/', '/en']) {
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator('header').getByRole('link', { name: /^(Időpontfoglalás|Book an appointment)$/ })).toBeInViewport({ ratio: 1 });
      if (width === 320) await expect(page.locator('header summary')).toBeInViewport({ ratio: 1 });
    }
  }
});
