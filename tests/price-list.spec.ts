import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { formatHuf } from '../src/lib/format';

const prices: { category: string; huf: number; extra?: boolean }[] = parse(readFileSync('src/content/prices.yaml', 'utf8'));

const lowest = (category: string) => Math.min(...prices.filter((p) => p.category === category && !p.extra).map((p) => p.huf));

test('the prices index opens with the cheapest exam of each list, from the price list', async ({ page }) => {
  await page.goto('/arak');
  const summary = page.getByRole('list', { name: 'Legalacsonyabb árak' });
  const from = (category: string) => `${formatHuf(lowest(category), 'hu')}-tól`;
  await expect(summary.getByRole('link')).toHaveText([`Röntgen ${from('rtg')}`, `MR-vizsgálat ${from('mr')}`, `CT-vizsgálat ${from('ct')}`, `Rehabilitáció és szakrendelés ${from('rehab')}`], { useInnerText: true });
  await summary.getByRole('link', { name: /^MR-vizsgálat/ }).click();
  await expect(page).toHaveURL('/rontgen-es-mr-arak#mr');
});

test('the English prices index leads to the English price lists', async ({ page }) => {
  await page.goto('/en/prices');
  const summary = page.getByRole('list', { name: 'Lowest prices' });
  await expect(summary.getByRole('link', { name: /^CT scan/ })).toHaveText(`CT scan from ${formatHuf(lowest('ct'), 'en')}`, { useInnerText: true });
  await summary.getByRole('link', { name: /^MRI scan/ }).click();
  await expect(page).toHaveURL('/en/x-ray-and-mri-prices#mr');
});

test('the price list search finds exams with or without accents and hides empty sections', async ({ page }) => {
  await page.goto('/rontgen-es-mr-arak');
  const search = page.getByLabel('Vizsgálat keresése');
  const visibleRows = page.locator('[data-price-section] li:visible');
  const total = await visibleRows.count();

  await search.fill('terd');
  await expect(visibleRows).toHaveCount(4);
  await expect(visibleRows.first()).toContainText('Térd');
  await expect(page.getByRole('heading', { name: 'Röntgenvizsgálatok' })).toBeHidden();
  await expect(page.getByText('4 találat')).toBeVisible();

  await search.fill('nincs ilyen vizsgálat');
  await expect(visibleRows).toHaveCount(0);
  await expect(page.getByText('Nincs találat', { exact: false })).toBeVisible();

  await search.fill('');
  await expect(visibleRows).toHaveCount(total);
});

test('a price row links to the exam page that covers it', async ({ page }) => {
  await page.goto('/rontgen-es-mr-arak');
  await page.getByRole('link', { name: 'Térd natív MR vizsgálata', exact: true }).click();
  await expect(page).toHaveURL(/\/mrvizsgalat\/terdizuleti-mr$/);
});

test('price rows keep the order of the clinic’s price file, not alphabetical order', async ({ page }) => {
  await page.goto('/rontgen-es-mr-arak');
  const xray = page.locator('section:has(#rontgen) li');
  await expect(xray.first()).toContainText('RTG vizsgálat 1 irányú');
  await expect(xray.last()).toContainText('RTG további felvétel');
});

test('the mobile MR shortcut keeps search in reach and matches the exam title or words in either order', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('.hero a[href$="#mr"]').click();
  const search = page.getByLabel('Vizsgálat keresése');
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#mr')).toBeInViewport({ ratio: 1 });
  expect((await search.boundingBox())!.y + (await search.boundingBox())!.height).toBeLessThan((await page.locator('#mr').boundingBox())!.y);

  await page.locator('#kiegeszito').evaluate((el) => el.scrollIntoView());
  await expect(search).toBeInViewport({ ratio: 1 });
  for (const query of ['térd MR', 'MR terd', 'Térdizületi MR', 'térdízületi MR']) {
    await search.fill(query);
    await expect(page.locator('[data-price-section] li:visible')).toHaveCount(4);
    await expect(page.getByRole('link', { name: 'Térd natív MR vizsgálata', exact: true })).toBeInViewport();
  }
  await search.fill('kontrasztos térd');
  await expect(page.locator('[data-price-section] li:visible')).toHaveCount(1);
  await search.fill('térd natív és kontraszt');
  await expect(page.locator('[data-price-section] li:visible')).toHaveText([/Térd natív és kontrasztos MR/]);
  await page.getByRole('link', { name: 'Összes árlista' }).click();
  await expect(page).toHaveURL('/arak');
});

test('English price search matches the English exam and preserves the language on return', async ({ page }) => {
  await page.goto('/en/x-ray-and-mri-prices#mr');
  await page.getByLabel('Search for an exam').fill('MRI knee');
  await expect(page.locator('[data-price-section] li:visible')).toHaveCount(4);
  await expect(page.getByRole('link', { name: 'All price lists' })).toHaveAttribute('href', '/en/prices');
});

test('patients can look up X-rays by name and distinguish prices with and without contrast', async ({ page }) => {
  await page.goto('/rontgen-es-mr-arak');
  const search = page.locator('[data-price-filter] input');
  const visible = page.locator('[data-price-section] li:visible');
  await search.fill('rontgen');
  await expect(visible).toHaveCount(await page.locator('section:has(#rontgen) li').count());
  await expect(visible.first()).toContainText('RTG');

  await page.goto('/en/x-ray-and-mri-prices');
  await search.fill('knee MRI with contrast');
  await expect(visible).toHaveCount(1);
  await expect(visible).toContainText('with and without contrast');
});

for (const [path, plain, combined, regions, regionName] of [
  ['/rontgen-es-mr-arak', 'térd natív MR', 'térd natív és kontrasztos MR', 'has-kismedence MR', 'Has és kismedence'],
  ['/en/x-ray-and-mri-prices', 'knee MRI without contrast', 'knee MRI with and without contrast', 'abdomen and pelvis MRI', 'Abdomen and pelvis'],
] as const) {
  test(`${plain} excludes the combined contrast exam`, async ({ page }) => {
    await page.goto(path);
    const search = page.locator('[data-price-filter] input');
    const visible = page.locator('[data-price-section] li:visible');
    await search.fill(plain);
    await expect(visible).toHaveCount(2);
    await expect(visible.first()).toContainText(plain, { ignoreCase: true });
    await search.fill(combined);
    await expect(visible).toHaveCount(1);
    await expect(visible).toContainText(combined, { ignoreCase: true });
  });

  test(`${regions} excludes single-region prices on the same exam page`, async ({ page }) => {
    await page.goto(path);
    await page.locator('[data-price-filter] input').fill(regions);
    const visible = page.locator('[data-price-section] li:visible');
    await expect(visible).toHaveCount(2);
    await expect(visible).toContainText([regionName, regionName]);
  });
}
