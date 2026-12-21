import { multilingual } from './languages';
import { test, expect } from '@playwright/test';

const sizes = [[320, 700], [360, 800], [375, 812], [390, 844], [430, 932], [768, 1024],
  [1280, 800], [1366, 768], [1440, 920]];

test('weekly homepage fits, stays Romanian and scrolls clear of the header', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'The viewport matrix runs once.');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    if (message.location().url.endsWith('/api/auth/me') && message.text().includes('401')) return;
    errors.push(message.text());
  });
  await page.addInitScript(() => {
    localStorage.setItem('language', 'en');
    localStorage.setItem('i18nextLng', 'en');
  });
  // Keep the upcoming-edition state stable even when the real quiz is underway.
  await page.route('**/api/schedule/current', async route => {
    const data = await (await route.fetch()).json();
    data.eventDate = new Date(Date.now() + 7 * 86400000).toISOString();
    data.isHappeningToday = data.isHappeningNow = false;
    data.currentEdition.maxTeams = 17;
    await route.fulfill({ json: data });
  });
  await page.goto('/');
  const hero = page.locator('#hero');
  const register = hero.getByRole('button', { name: 'ÎNSCRIE-ȚI ECHIPA ACUM' });
  await expect(register).toBeVisible();
  await page.reload();
  await expect(register).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
  if (!multilingual) {
    await expect(page.locator('button[lang]')).toHaveCount(0);
  }
  await expect(hero.getByRole('button')).toHaveCount(2);
  await expect(hero).not.toContainText(/5 runde|Sezonul |S\d+E\d+/);
  await expect(hero).toContainText('1–6 jucători/echipă · 10 lei/persoană');
  await expect(hero).toContainText('/ 17 echipe înscrise');
  await expect(page.getByText('URMĂTOAREA EDIȚIE ÎN', { exact: true })).toHaveCount(1);
  await expect(page.getByText('SECUNDE', { exact: true })).toHaveCount(1);
  const countdown = page.locator('#registration + section + div:has(+ #games)');
  const seconds = countdown.getByText('SECUNDE', { exact: true }).locator('..');
  const initial = await seconds.innerText();
  await expect.poll(() => seconds.innerText()).not.toBe(initial);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const logo = await hero.locator('img').boundingBox();
    const header = await page.locator('header').boundingBox();
    const cta = await register.boundingBox();
    const bottom = cta!.y + cta!.height;
    await page.screenshot({ path: test.info().outputPath(`hero-${width}.png`) });
    expect(logo!.width).toBe(width >= 1024 ? 440 : width >= 768 ? 422 : 282);
    expect(logo!.height).toBe(logo!.width);
    expect(logo!.y).toBeGreaterThan(header!.y + header!.height);
    if (width >= 360) expect.soft(bottom, String(width)).toBeLessThanOrEqual(height);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect.soft(await hero.locator('.hero-details').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await register.click();
    expect(Math.abs((await page.locator('#registration').boundingBox())!.y - 100)).toBeLessThan(2);
    for (const [index, id] of ['hero', 'registration', 'games', 'leaderboard', 'prizes', 'rulebook'].entries()) {
      if (width < 1280) await page.getByRole('button', { name: 'Deschide meniul' }).click();
      await page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button').nth(index).click();
      const top = await page.locator('#' + id).evaluate(node => node.getBoundingClientRect().top);
      expect.soft(Math.abs(top - (index ? 100 : 0)), width + ' ' + id + ' ' + top).toBeLessThan(2);
    }
  }
  expect(errors).toEqual([]);
});

test('the countdown retains today, live and unscheduled states', async ({ page }) => {
  const data = await (await page.request.get('/api/schedule/current')).json();
  await page.route('**/api/schedule/current', route => route.fulfill({ json: data }));
  const countdown = page.locator('#registration + section + div:has(+ #games)');
  for (const [hours, label] of [
    [1, 'EDIȚIA ARE LOC ASTĂZI LA ORA'],
    [-1, 'EDIȚIA ARE LOC CHIAR ACUM LA'],
    [-5, 'Următoarea ediție nu a fost încă programată.'],
  ] as const) {
    data.eventDate = new Date(Date.now() + hours * 3600000).toISOString();
    data.isHappeningToday = true;
    data.isHappeningNow = hours < 0;
    await page.goto('/');
    await expect(countdown).toContainText(label);
    await expect(page.locator('#hero').getByRole('button', { name: 'ÎNSCRIE-ȚI ECHIPA ACUM' })).toHaveCount(hours > 0 ? 1 : 0);
  }
});
