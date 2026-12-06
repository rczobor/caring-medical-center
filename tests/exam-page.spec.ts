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
