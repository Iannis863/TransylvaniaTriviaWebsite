import { test, expect, type Page } from '@playwright/test';

const widths = [320, 360, 390, 402, 768, 1280, 1440];
async function fits(page: Page, selector: string, name: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const target = page.locator(selector);
    await target.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    expect(await target.evaluate(node => node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1), name + width).toBe(true);
    if (name === 'form') {
      expect(await target.locator('h2').evaluate(node => node.clientHeight < 2 * parseFloat(getComputedStyle(node).lineHeight))).toBe(true);
    }
    if ([320,402,1440].includes(width)) await target.screenshot({path:test.info().outputPath(name + width + '.png')});
  }
}

test('registration, attribution and protected report fit all requested widths', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'The explicit width matrix runs once.');
  await page.route('**/api/**', route => route.continue({headers:{ ...route.request().headers(), 'x-forwarded-for':'192.0.2.165' }}));
  await page.goto('/');
  await page.waitForLoadState('load');
  const form = page.locator('#registration');
  await expect(form.getByRole('heading', { name: 'ÎNSCRIE-ȚI ECHIPA', exact:true })).toBeVisible();
  await expect(page.locator('header')).toContainText(/Ediția #\d+ • [A-ZȘȚÎĂÂ]/);
  await expect(page.locator('header')).not.toContainText(/20\d\d/);
  await expect(page.locator('#hero')).toContainText('DATĂ & ORĂ');
  await expect(form).toContainText(/ora \d\d:\d\d\./);
  await expect(form).toContainText('10 lei/persoană · Plata la locație, cash sau card.');
  await expect(form).not.toContainText('Apropo');
  await expect(form).not.toContainText('De ce să îți creezi un cont?');
  await fits(page, '#registration', 'form');
  await page.getByRole('button', {name:'AUTENTIFICARE', exact:true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', {name:'Cont Nou'}).click();
  await expect(dialog).toContainText('Participarea la quiz este posibilă și fără cont.');
  await fits(page, '[role="dialog"]', 'account');
  await page.keyboard.press('Escape');
  const name = 'Trivia ' + Date.now();
  await form.getByLabel('Nume Echipă *').fill(name);
  await form.getByLabel('Nume Căpitan *').fill('Test Participant');
  await form.getByLabel('Adresă Email').fill('guest@example.test');
  const booked = page.waitForResponse(r => r.url().endsWith('/api/registrations') && r.request().method() === 'POST');
  await form.locator('button[type=submit]').click();
  const { editionId } = await (await booked).json();
  await expect(form).toContainText('Înscriere confirmată!');
  await expect(form).toContainText('Apropo, cum ai aflat de noi?');
  await fits(page, '#registration', 'success');
  await page.route('**/api/registrations/*/confirmation', route => route.fulfill({ status:503 }), { times:1 });
  await form.getByRole('button',{name:'Instagram'}).click();
  await expect(form.getByRole('alert')).toContainText('Înscrierea rămâne valabilă');
  await expect(page.getByRole('heading', {name, exact:true})).toHaveCount(1);
  await form.getByRole('button', {name:'Altă echipă', exact:true}).click();
  await form.getByLabel('Ce echipă v-a recomandat?').fill('Prietenii din Cluj');
  await form.getByRole('button', {name:'Salvează'}).click();
  await expect(form).toContainText('Mulțumim pentru răspuns!');
  await form.getByRole('button', {name:'Închide'}).click();
  await page.goto('/admin');
  await page.getByLabel('Parolă de Administrator').fill('browser-test-admin');
  await page.getByRole('button', {name:'Autentifică-te', exact:true}).click();
  await page.getByRole('button', {name:'Surse de înscriere'}).click();
  const report = page.locator('section').filter({ hasText:'Răspunsuri individuale' });
  await expect(report.getByRole('row').filter({hasText:name})).toContainText('Prietenii din Cluj');
  await fits(page, 'section:has-text("Răspunsuri individuale")', 'report');
  await report.getByRole('combobox', {name:'Ediție', exact:true}).selectOption(editionId === 's1-e1' ? 's1-e2' : 's1-e1');
  await expect(page.getByText('Nu există răspunsuri pentru selecția curentă.')).toBeVisible();
});

test('captain attendance, queue, approval and cancellation stay in sync', async ({ page }) => {
  await page.route('**/api/**', route => route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': '192.0.2.166' } }));
  const name = 'Captain ' + Date.now();
  await page.request.post('/__test/team', { data: { name } });
  await page.request.post('/__test/capacity', { data: { full: true } });
  try {
    await page.goto('/');
    const form = page.locator('#registration');
    const queue = page.locator('ol').filter({ hasText: name });
    await expect(page.locator('#hero')).toContainText('INTRĂ PE LISTA DE AȘTEPTARE');
    await expect(form.locator('h2')).toHaveText('LISTA DE AȘTEPTARE');
    await expect(form).not.toContainText('Rezervă masa');
    const participants = form.getByLabel('Câți jucători participă la această ediție?');
    await expect(participants).toHaveValue('1');
    await participants.selectOption('5');
    if (test.info().project.name === 'desktop') await fits(page, '#registration', 'captain');
    const response = page.waitForResponse(r => r.url().endsWith('/api/registrations') && r.request().method() === 'POST');
    await form.getByRole('button', { name: 'INTRĂ PE LISTA DE AȘTEPTARE', exact: true }).first().click();
    const booking = await (await response).json();
    expect(booking.memberCount).toBe(5);
    await expect(form).toContainText('Momentan nu ai o masă rezervată.');
    await expect(queue).toContainText('5 jucători');
    await expect(queue).toContainText('#1');
    if (test.info().project.name === 'desktop') await fits(page, '#registration', 'waiting');
    await form.getByRole('button', { name: 'Instagram' }).click();
    await expect(form).toContainText('Mulțumim pentru răspuns!');
    const headers = { 'X-Admin-Password': 'browser-test-admin' };
    const path = '/api/admin/registrations/' + booking.id;
    expect((await page.request.post(path + '/approve', { headers })).ok()).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(form).toContainText('Înscriere confirmată!');
    await expect(page.getByText('Ordinea este cronologică.', { exact: false })).toHaveCount(0);
    await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(1);
    expect((await page.request.delete(path, { headers })).ok()).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(form).toContainText('Rezervarea a fost anulată.');
    await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(0);
  } finally {
    await page.request.post('/__test/capacity', { data: { full: false } });
  }
});

test('actual weekly confirmations remember only answered names across captains, devices and seasons', async ({ page, browser, isMobile }) => {
  const series = 'names-' + Date.now();
  const base = 'Hingherii ' + Date.now();
  const question = 'Apropo, cum ai aflat de noi?';
  const thanks = 'Mulțumim pentru răspuns!';
  const admin = { 'X-Admin-Password': 'browser-test-admin' };
  const form = page.locator('#registration');
  const ip = isMobile ? '192.0.2.176' : '192.0.2.175';
  await page.route('**/api/**', route => route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }));
  async function edition(number: number) {
    expect((await page.request.post('/__test/acquisition-edition', { data: { number, series } })).ok()).toBe(true);
    if (number) await page.goto('/');
  }
  async function book(target: Page, team: string, ask: boolean, quick = false) {
    const section = target.locator('#registration');
    if (!quick) {
      await section.getByLabel('Nume Echipă *').fill(team);
      await section.getByLabel('Nume Căpitan *').fill(target === page ? 'Captain One' : 'Other Captain');
      await section.getByLabel('Adresă Email').fill(target === page ? 'one@example.test' : 'two@example.test');
    }
    const response = target.waitForResponse(r => r.url().endsWith('/api/registrations') && r.request().method() === 'POST');
    if (quick) await section.getByRole('button', { name: '1-CLICK ÎNSCRIERE ECHIPĂ' }).click();
    else await section.locator('button[type=submit]').click();
    const res = await response;
    expect(res.status()).toBe(201);
    expect(await res.json()).toMatchObject({ askSource: ask, receipt: expect.any(String) });
    await expect(section).toContainText('Înscriere confirmată!');
    await expect(section.getByText(question, { exact: true })).toHaveCount(ask ? 1 : 0);
    await expect(section).not.toContainText(thanks);
    await expect(section.getByRole('button', { name: 'Închide' })).toBeVisible();
  }
  const another = () => form.getByRole('button', { name: 'Înscrie O Altă Echipă', exact: true }).click();
  const device = await browser.newPage({ viewport: { width: isMobile ? 1280 : 390, height: 900 }, extraHTTPHeaders: { 'x-forwarded-for': ip } });
  try {
    await edition(1);
    await book(page, base, true);
    const box = form.locator('div:has(> [role="status"])').first();
    await expect(box.getByRole('button')).toHaveCount(12);
    await page.evaluate(() => document.fonts.ready);
    await form.evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await form.screenshot({path:test.info().outputPath('acquisition-confirmation.png')});
    await form.getByRole('button', { name: 'Închide' }).click();
    await expect(page.getByRole('heading', { name: base, exact: true })).toBeVisible();
    await edition(2);
    await book(page, base, true);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/registrations/*/confirmation', async route => {
      if (route.request().method() === 'POST') await pending;
      await route.continue();
    }, { times: 1 });
    await form.getByRole('button', { name: 'Instagram' }).click();
    await expect(form).toContainText('Se salvează…');
    await expect(form.getByRole('button', { name: 'Instagram' })).toBeDisabled();
    await expect(form).not.toContainText(thanks);
    release();
    await expect(form).toContainText(thanks);
    await another();
    await book(page, base + ' 2', true);
    await form.getByRole('button', { name: 'Altă echipă', exact: true }).click();
    await form.getByRole('button', { name: 'Omite' }).click();
    await expect(form).toContainText(thanks);
    await another();
    await book(page, base + ' Junior', true);
    await form.getByRole('button', { name: 'Altă echipă', exact: true }).click();
    await form.getByLabel('Ce echipă v-a recomandat?').fill('Echipa Far');
    await form.getByRole('button', { name: 'Salvează' }).click();
    await expect(form).toContainText(thanks);
    await page.reload();
    await edition(3);
    await device.goto('/');
    await book(device, '  ' + base.toUpperCase().replace(' ', '   ') + '  ', false);
    await device.reload();
    await book(device, base + ' 2', false);
    await book(page, base + ' Junior', false);
    await page.request.post('/__test/team', { data: { name: base } });
    await edition(4);
    await book(page, base, false, true);
    const report = await (await page.request.get('/api/admin/acquisition?edition=' + series + '-e2', { headers: admin })).json();
    expect(report.total).toBe(3);
    expect(report.records).toHaveLength(3);
    expect(report.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ teamName: base, source: 'instagram' }),
      expect.objectContaining({ teamName: base + ' 2', source: 'team', referrer: null }),
      expect.objectContaining({ teamName: base + ' Junior', source: 'team', referrer: 'Echipa Far' }),
    ]));
    expect(report.unnamedReferrals).toBe(1);
    expect(report.referrals).toEqual([{ name: 'Echipa Far', count: 1 }]);
    await page.goto('/admin');
    await page.getByLabel('Parolă de Administrator').fill('browser-test-admin');
    await page.getByRole('button', { name: 'Autentifică-te', exact: true }).click();
    await page.getByRole('button', { name: 'Surse de înscriere' }).click();
    await page.getByRole('combobox', {name:'Ediție', exact:true}).selectOption(series + '-e2');
    await expect(page.getByText('Acoperire date', {exact:true})).toBeVisible();
    const sources = page.locator('table').first();
    await expect(sources.getByRole('row').filter({ hasText: 'Instagram' })).toContainText('33,3');
    await expect(sources.getByRole('row').filter({ hasText: 'Altă echipă' })).toContainText('66,7');
    await expect(page.getByText('Echipa Far', { exact: true }).first()).toBeVisible();
  } finally {
    await device.close();
    await edition(0);
  }
});

test('signed-in captain using the full form gets the survey once and can close a saved referral', async ({ page, isMobile }) => {
  const name = 'Club ' + Date.now();
  const ip = isMobile ? '192.0.2.178' : '192.0.2.177';
  await page.route('**/api/**', route => route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }));
  const series = 'captain-' + Date.now();
  const team = await (await page.request.post('/__test/team', { data: { name } })).json();
  const form = page.locator('#registration');
  try {
    for (const number of [1, 2]) {
      await page.request.post('/__test/acquisition-edition', { data: { number, series } });
      await page.goto('/');
      await expect(form.getByLabel('Nume Echipă *')).toHaveValue(name);
      const response = page.waitForResponse(r => r.url().endsWith('/api/registrations') && r.request().method() === 'POST');
      if (number === 1) await form.locator('button[type=submit]').click();
      else await form.getByRole('button', { name: '1-CLICK ÎNSCRIERE ECHIPĂ' }).click();
      expect(await (await response).json()).toMatchObject({ teamId: team.id, askSource: number === 1 });
      await expect(form).toContainText('Înscriere confirmată!');
      if (number === 1) {
        await form.getByRole('button', { name: 'Altă echipă', exact: true }).click();
        await expect(form.getByPlaceholder('Numele echipei (opțional)')).toBeVisible();
        await form.getByRole('button', { name: 'Închide' }).click();
      } else {
        await expect(form).not.toContainText('Apropo');
        await expect(form).not.toContainText('Ce echipă v-a recomandat?');
      }
    }
  } finally {
    await page.request.post('/__test/acquisition-edition', { data: { number: 0, series } });
  }
});

test('YouTube, historical university and optional other explanations stay separate', async ({ page, isMobile }) => {
  const series = 'sources-' + Date.now();
  const ip = isMobile ? '192.0.2.191' : '192.0.2.190';
  await page.route('**/api/**', route => route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }));
  const form = page.locator('#registration');
  const thanks = 'Mulțumim pentru răspuns!';
  const explanation = 'La podcastul <b>Ora de quiz</b> & prieteni';
  const details = form.getByLabel('Unde ai auzit de noi?');
  const button = (name: string) => form.getByRole('button', { name, exact: true });
  const switchEdition = async (number: number) => {
    const res = await page.request.post('/__test/acquisition-edition', { data: { number, series, historicalUniversity: true } });
    expect(res.ok()).toBe(true);
    if (number) await page.goto('/');
  };
  async function book(suffix: string, eligible = true) {
    await form.getByLabel('Nume Echipă *').fill(series + ' ' + suffix);
    await form.getByLabel('Nume Căpitan *').fill('Test Participant');
    await form.getByLabel('Adresă Email').fill('another@example.test');
    await form.locator('button[type=submit]').click();
    await expect(form).toContainText('Înscriere confirmată!');
    await expect(button('YouTube')).toHaveCount(eligible ? 1 : 0);
    await expect(details).toHaveCount(0);
  }
  try {
    await switchEdition(1);
    await book('Video');
    const choices = button('YouTube').locator('..');
    await expect(choices.getByRole('button')).toHaveText([
      'Instagram', 'TikTok', 'Facebook', 'YouTube', 'Prieteni sau colegi', 'Altă echipă',
      'Afișe sau invitații', 'Direct de la locație', 'Google', 'Altă sursă',
    ]);
    await expect(form).not.toContainText('Eveniment universitar');
    expect(await choices.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(2);
    await button('YouTube').click();
    await expect(form).toContainText(thanks);
    for (const suffix of ['Podcast', 'Skip', 'Blank', 'Close']) {
      await button('Înscrie O Altă Echipă').click();
      await book(suffix);
      await button('Altă sursă').click();
      await expect(details).toHaveAttribute('placeholder', 'Spune-ne cum ai aflat de Transilvania Trivia...');
      await expect(details).toHaveAttribute('maxlength', '200');
      if (suffix === 'Podcast') {
        if (!isMobile) await fits(page, '#registration', 'other');
        await details.fill('   La podcastul  <b>Ora de quiz</b>\n& prieteni   ');
        await button('Salvează').click();
      } else if (suffix === 'Skip') await button('Omite').click();
      else if (suffix === 'Blank') {
        await details.fill('    ');
        await button('Salvează').click();
      } else {
        await button('Închide').click();
        break;
      }
      await expect(form).toContainText(thanks);
    }
    await switchEdition(2);
    for (const suffix of ['VIDEO', 'Podcast', 'Skip', 'Blank', 'Close', 'Campus']) {
      await book(suffix, false);
      await button('Închide').click();
    }
    await page.goto('/admin');
    await page.getByLabel('Parolă de Administrator').fill('browser-test-admin');
    await page.getByRole('button', { name: 'Autentifică-te', exact: true }).click();
    await page.getByRole('button', { name: 'Surse de înscriere' }).click();
    const edition = page.getByRole('combobox', { name: 'Ediție', exact: true });
    await edition.selectOption(series + '-e1');
    const breakdown = page.locator('table').first();
    for (const name of ['YouTube', 'Eveniment universitar']) {
      const row = breakdown.getByRole('row').filter({ hasText: name });
      await expect(row.getByRole('cell').nth(1)).toHaveText('1');
      await expect(row.getByRole('cell').nth(2)).toContainText('16,7');
    }
    await expect(breakdown.getByRole('row').filter({ hasText: 'Altă sursă' }).getByRole('cell').nth(1)).toHaveText('4');
    const custom = page.getByRole('heading', { name: 'Alte surse raportate' }).locator('..');
    await expect(custom.getByRole('listitem')).toHaveCount(1);
    await expect(custom).toContainText(series + ' Podcast');
    await expect(custom.locator('time')).toBeVisible();
    await expect(custom).toContainText(explanation);
    await expect(custom.locator('b')).toHaveCount(0);
    const records = page.locator('table').last();
    await expect(records.locator('tbody tr')).toHaveCount(6);
    await expect(records.locator('thead')).toContainText('Detalii');
    await expect(records.locator('tbody tr').filter({ hasText: 'Podcast' })).toContainText(explanation);
    await expect(records.locator('tbody tr').filter({ hasText: 'Skip' })).toContainText('—');
    if (!isMobile) await fits(page, 'section:has-text("Răspunsuri individuale")', 'other-report');
    await edition.selectOption(series + '-e2');
    await expect(page.getByText('Nu există răspunsuri pentru selecția curentă.')).toBeVisible();
    await expect(custom).toHaveCount(0);
  } finally {
    await switchEdition(0);
  }
});
