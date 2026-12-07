import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const knee = '/mrvizsgalat/terdizuleti-mr';
const clinics: { id: string; name: string; booking: { service: string }[] }[] = parse(readFileSync('src/content/clinics.yaml', 'utf8'));
const mrClinics = clinics.filter((c) => c.booking.some((b) => b.service === 'mr'));

test('the header booking button jumps to the exam page’s own booking panel', async ({ page }) => {
  await page.goto(knee);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Időpontfoglalás' })).toHaveAttribute('href', '#foglalas');
});

test('the steps rise and their gold line draws as the page scrolls', async ({ page }) => {
  await page.goto(knee);
  const animation = (selector: string) => page.locator(selector).first().evaluate((el) => `${getComputedStyle(el).animationName} on ${getComputedStyle(el).animationTimeline}`);
  expect(await animation('.reveal')).toBe('reveal on view()');
  expect(await animation('.draw-down')).toBe('draw-down on view()');
});

// An exam without price rows: the page says so and leads to the clinics' numbers.
test('an exam without a price says to ask by phone, and that leads to the booking panel', async ({ page }) => {
  await page.goto('/mrvizsgalat/orrmellekureg-mr');
  const facts = page.locator('dl', { has: page.getByText('Itt foglalható:') });
  await expect(facts.getByRole('link', { name: 'Telefonon érdeklődjön' })).toHaveAttribute('href', '#foglalas');
  await expect(page.locator('#foglalas').getByRole('link', { name: /hívása$/ })).toHaveCount(mrClinics.length);
});

// The clinic buttons are one row of equal columns, whatever the font's metrics: a row that wrapped
// put the clinics behind the booking bar at 320 px, and moved a button when the web font arrived.
test('on narrow phones the clinics stay in one row of whole names, before the web font arrives too', async ({ page }) => {
  const sizes = [
    { width: 320, height: 568 },
    { width: 360, height: 640 },
  ];
  const measure = async () => {
    const seen = [];
    for (const size of sizes) {
      await page.setViewportSize(size);
      seen.push(
        await page.locator('dl', { has: page.getByText('Itt foglalható:') }).evaluate((block) => {
          const buttons = [...block.querySelectorAll('li a')].map((a) => ({ a, box: a.getBoundingClientRect() }));
          return {
            rows: new Set(buttons.map(({ box }) => box.top)).size,
            widths: new Set(buttons.map(({ box }) => Math.round(box.width))).size,
            shortest: Math.min(...buttons.map(({ box }) => box.height)),
            // A label that doesn't fit shrinks or wraps inside its button; it never pokes out of it.
            cutOff: buttons.filter(({ a, box }) => [...a.querySelectorAll('span')].some((s) => s.getBoundingClientRect().left < box.left || s.getBoundingClientRect().right > box.right)).length,
            clearOfBar: Math.max(...buttons.map(({ box }) => box.bottom)) <= document.querySelector('[data-booking-bar]')!.getBoundingClientRect().top,
            blockHeight: block.getBoundingClientRect().height,
          };
        }),
      );
    }
    return seen;
  };
  // Astro's fallback faces ("… fallback: Arial") load the system's Arial, resized to Source Sans 3's
  // metrics. They count as loaded faces, but they are the fallback, not web fonts.
  const loadedFaces = (fallback: boolean) =>
    page.evaluate(async (fallback) => [...(await document.fonts.ready)].filter((f) => f.status === 'loaded' && f.family.includes(' fallback: ') === fallback).length, fallback);

  await page.route(/\.woff2$/, (route) => route.abort());
  await page.goto(knee);
  expect(await loadedFaces(false)).toBe(0);
  // Without Arial the browser falls back to an unadjusted system font, which this test can't hold to the web font's size.
  const arial = await page.evaluate(() => new FontFace('Arial probe', 'local("Arial")').load().then(() => true, () => false));
  test.skip(!arial, 'Needs Arial, which the size-matched fallback font is made from');
  expect(await loadedFaces(true)).toBeGreaterThan(0);
  const fallback = await measure();

  await page.unroute(/\.woff2$/);
  await page.reload();
  expect(await loadedFaces(false)).toBeGreaterThan(0);
  const loaded = await measure();

  for (const seen of [...fallback, ...loaded]) expect(seen).toMatchObject({ rows: 1, widths: 1, cutOff: 0 });
  expect(Math.min(...[...fallback, ...loaded].map((seen) => seen.shortest))).toBeGreaterThanOrEqual(44);
  // The block is as tall with either font, so the page below it doesn't move when the web font arrives.
  expect(loaded.map((seen) => seen.blockHeight)).toEqual(fallback.map((seen) => seen.blockHeight));
  expect(loaded.map((seen) => seen.clearOfBar)).toEqual([true, true]);
});

// The photo strip shrinks with the screen's height, so the block stays above the fixed booking bar.
test('on short phones the clinics stay clear of the booking bar, a two-line title included', async ({ page }) => {
  for (const [width, height, exam] of [
    [360, 640, '/mrvizsgalat/nyaki-gerinc-es-nyaki-lagyresz-mr'],
    [375, 667, '/en/mri/cervical-spine-and-neck-mri'],
    [320, 601, knee],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(exam);
    const clinics = (await page.locator('dl.bg-gold li a').last().boundingBox())!;
    const bar = (await page.locator('[data-booking-bar]').boundingBox())!;
    expect(clinics.y + clinics.height, `${exam} at ${width}×${height}`).toBeLessThanOrEqual(bar.y);
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the first screen holds every decision fact, and each clinic leads to its own booking row', async ({ page }) => {
    await page.goto(knee);
    const facts = page.locator('dl', { has: page.getByText('Itt foglalható:') });
    // Price first, then time, report and referral: each value on one line beside its label.
    await expect(facts.locator('dt')).toHaveText(['Ár', 'Vizsgálati idő', 'Lelet', 'Beutaló', 'Itt foglalható:']);
    await expect(facts.locator('dd').first()).toHaveText(/^[\d\s]+Ft-tól$/);
    const rows = await facts.locator('dd:not(:has(ul))').evaluateAll((dds) =>
      dds.map((dd) => {
        const [label, value] = [dd.previousElementSibling!.getBoundingClientRect(), dd.getBoundingClientRect()];
        return { lines: dd.getClientRects().length, besideLabel: value.left >= label.right && label.top < value.bottom && value.top < label.bottom };
      }),
    );
    expect(rows).toEqual(Array(4).fill({ lines: 1, besideLabel: true }));

    // The whole block shows on the first screen, above the booking bar.
    const block = (await facts.boundingBox())!;
    const bar = (await page.locator('[data-booking-bar]').boundingBox())!;
    expect(block.y).toBeGreaterThanOrEqual(0);
    expect(block.y + block.height).toBeLessThanOrEqual(bar.y);

    for (const { id, name } of mrClinics) {
      const link = facts.getByRole('link', { name: `${name}, foglalás és telefonszám` });
      await expect(link).toHaveAttribute('href', `#foglalas-${id}`);
      const target = (await link.boundingBox())!;
      expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
    }
    const last = mrClinics.at(-1)!;
    await facts.getByRole('link', { name: `${last.name}, foglalás és telefonszám` }).click();
    const row = page.locator(`#foglalas-${last.id}`);
    await expect(row.getByRole('heading', { name: last.name })).toBeInViewport();
    await expect(row.getByRole('link', { name: `Online foglalás, ${last.name}` })).toBeInViewport();
  });

  test('the booking bar leads to the booking panel, then steps aside', async ({ page }) => {
    await page.goto(knee);
    const bar = page.locator('[data-booking-bar]');
    const book = bar.getByRole('link', { name: 'Időpontfoglalás' });
    await expect(book).toBeInViewport();

    await book.click();
    await expect(page.locator('#foglalas')).toBeInViewport();
    await expect(bar).toHaveAttribute('data-hidden');
    // Hidden means out of reach too: not focusable or clickable while off screen.
    await expect(bar).toHaveJSProperty('inert', true);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).not.toHaveAttribute('data-hidden');
    await expect(book).toBeInViewport();
  });
});

test.describe('on a short laptop screen', () => {
  test.use({ viewport: { width: 1280, height: 480 } });

  test('the sticky booking panel stays within the viewport, so every clinic is reachable', async ({ page }) => {
    await page.goto(knee);
    await page.locator('#tudnivalok').scrollIntoViewIfNeeded();
    const box = await page.locator('aside:has(#foglalas)').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(480);
  });
});
