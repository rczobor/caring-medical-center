import { expect, test } from '@playwright/test';

const rheumatology = '/szakrendelesek/reumatologia';

test.describe('on a laptop', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the doctors and their booking buttons sit beside the copy and stay in view', async ({ page }) => {
    await page.goto(rheumatology);
    const doctors = page.getByRole('region', { name: 'Orvosaink' });
    const book = doctors.getByRole('link', { name: 'Online foglalás, Dr. Pál Mónika' });
    await expect(book).toHaveAttribute('href', 'https://drpalmonika.hu/');
    await expect(doctors.getByRole('link', { name: 'Online foglalás, Dr. Selyem Réka Erzsébet' })).toBeVisible();

    // Halfway down the copy, the panel is still on screen, right of the text.
    await page.getByRole('heading', { name: 'Javasolt vizsgálatok' }).scrollIntoViewIfNeeded();
    await expect(book).toBeInViewport();
    const copy = await page.locator('.copy').boundingBox();
    const panel = await doctors.boundingBox();
    expect(panel!.x).toBeGreaterThan(copy!.x + copy!.width);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the doctors follow the copy, and the booking bar leads to them', async ({ page }) => {
    await page.goto(rheumatology);
    const doctors = page.getByRole('region', { name: 'Orvosaink' });
    const copy = await page.locator('.copy').boundingBox();
    expect((await doctors.boundingBox())!.y).toBeGreaterThan(copy!.y + copy!.height);

    await page.locator('[data-booking-bar]').getByRole('link', { name: 'Időpontfoglalás' }).click();
    await expect(doctors.getByRole('link', { name: 'Online foglalás, Dr. Pál Mónika' })).toBeInViewport();
  });

  test('the closing band books through the doctors too, and the bar steps aside for it', async ({ page }) => {
    await page.goto(rheumatology);
    const band = page.getByRole('region', { name: 'Foglaljon időpontot rendelőnkbe!' });
    await expect(band.getByRole('link', { name: 'Időpontfoglalás' })).toHaveAttribute('href', '#foglalas');

    // The band at the top of the screen, the doctors panel above it and out of view.
    await band.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect(page.getByRole('region', { name: 'Orvosaink' })).not.toBeInViewport();
    await expect(page.locator('[data-booking-bar]')).toHaveAttribute('data-hidden');
  });
});

for (const [path, destination, phone] of [
  ['/szakrendelesek/ortopedia-traumatologia-sportsebeszet', 'medicalpoint/doctors?specializationId=10012928', '+3618009771'],
  ['/en/specialist-clinics/naturopathy-phytotherapy', 'medicalpoint/doctors?specializationId=10053071', '+3618009771'],
  ['/szakrendelesek/surgossegi', 'emineo/doctors?specializationId=66183', '+3617733333'],
  ['/ct-vizsgalatok', 'caring-medical-center/specializations?qualificationId=90036', '+36703431912'],
  ['/en/ct-prices', 'caring-medical-center/specializations?qualificationId=90036', '+36703431912'],
  ['/en/mammography', 'caring-medical-center/doctors?specializationId=97050,10102684', '+36703431912'],
] as const) {
  test(`${path} keeps booking and calling with the provider offering the service`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await page.locator('[data-booking-bar] a').click();
    const online = page.locator('#foglalas a[href^="https:"]');
    await expect(online).toBeInViewport();
    await expect(online).toHaveAttribute('href', `https://medicall.cc/idopontfoglalas/${destination}`);
    await expect(page.locator('#foglalas a[href^="tel:"]')).toHaveAttribute('href', `tel:${phone}`);
    await expect(page.locator('[aria-labelledby="zaro-foglalas"] a[href^="tel:"]')).toHaveAttribute('href', `tel:${phone}`);
  });
}

test('specialties without a booking system lead to reception beside the doctor', async ({ page }) => {
  await page.goto('/szakrendelesek/kardiologia');
  await page.locator('header a[href="#foglalas"]').click();
  await expect(page.locator('#foglalas a[href="tel:+3618009771"]')).toBeInViewport();
});

test('X-ray clinic shortcuts each open the corresponding provider and phone number', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [id, name] of [['point', 'Caring Medical Point'], ['buda', 'Caring Medical Buda']] as const) {
    await page.goto('/rontgenvizsgalat');
    const shortcut = page.getByRole('link', { name: `${name}, foglalás és telefonszám` });
    await expect(shortcut).toBeInViewport();
    await shortcut.click();
    const row = page.locator(`#foglalas-${id}:target`);
    await expect(row.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(row.locator('a[href^="tel:"]')).toBeInViewport();
  }
});
