import { multilingual } from './languages';
import { test, expect, type Page } from "@playwright/test";

async function admin(page: Page) {
  await page.route("**/api/**", route => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": "192.0.2.155" } }));
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button", { name: "Autentifică-te", exact: true }).click();
}

test("older edition records open and HTML responses give a recoverable error", async ({ page }) => {
  await admin(page);
  await page.route("**/api/admin/editions", async route => {
    const rows = await (await route.fetch()).json();
    for (const row of rows) delete row.capacity;
    await route.fulfill({ json: rows });
  });
  await page.route("**/api/admin/seasons/1/capacity", route => route.fulfill({ contentType: "text/html", body: "<html>old server</html>" }));
  await page.getByRole("button", { name: "Reîncarcă", exact: true }).click();
  await page.getByRole("button", { name: /S1 · E1 / }).first().click();
  await expect(page.getByRole("combobox", { name: "Capacitatea ediției" })).toHaveValue("season");
  await page.getByText("Capacitatea sezonului", { exact: true }).click();
  await page.getByRole("button", { name: "Salvează capacitatea sezonului" }).click();
  await expect(page.getByRole("alert")).toContainText("Repornește serverul");
  await expect(page.getByText("Pagina nu a putut fi încărcată.")).toHaveCount(0);
});

test("long venue names, copy and prizes wrap within a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route("**/api/schedule/current", async route => {
    const data = await (await route.fetch()).json();
    const site = data.website;
    site.venue = { name: "N".repeat(100), short: "W".repeat(48), address: "z".repeat(240) };
    site.title.ro = "X".repeat(100);
    site.subtitle.ro = "Z".repeat(320);
    site.prizes[0].title.ro = "H".repeat(120);
    site.prizes[0].description.ro = "x".repeat(600);
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  await expect(page.locator("#hero h1")).toHaveText("X".repeat(100));
  await expect(page.locator("#prizes")).toContainText("H".repeat(120));
  await expect(page.locator("#registration")).toContainText("Formular de înscriere");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(page.locator("#hero")).toContainText("N".repeat(100));
  await expect(page.locator("#hero")).not.toContainText("Z".repeat(320));
});

test("venue presets, artwork, bilingual copy and prizes publish independently and survive reload", async ({ page, context, isMobile }) => {
  await admin(page);
  const website = page.getByRole("button", { name: "Website", exact: true });
  await website.click();
  const region = (name: string) => page.getByRole("region", { name, exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const venue = region("Locație");
  await expect(venue).toContainText("CinCin");
  await expect(venue).toContainText("Pe site");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  if (isMobile) {
    const track = await venue.locator(".snap-x").boundingBox();
    const session = await context.newCDPSession(page);
    const y = track!.y + 40, x = track!.x + track!.width - 10;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{x, y}] });
    for (let i = 1; i <= 5; i++) await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - i * track!.width / 6, y }] });
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else await venue.getByRole("button", { name: "Configurația următoare" }).click();
  await venue.getByRole("button", { name: "Activează" }).click();
  await expect(venue).toContainText("Pe site");
  const home = await context.newPage();
  await home.goto("/");
  await expect(home.locator("h1")).toHaveText(/INSOMNIA/i);
  await expect(home.locator("#hero")).toContainText("Insomnia");
  await expect(home.locator("footer")).toContainText("Universității");
  await venue.getByRole("button", { name: "Configurația anterioară" }).click();
  await venue.getByRole("button", { name: "Activează" }).click();
  await expect(venue).toContainText("Pe site");

  const dialog = page.getByRole("dialog");
  for (const section of ["Titlu", "Subtitlu", "Logo", "Premii"]) {
    const row = region(section);
    await row.getByRole("button", { name: "Adaugă" }).click();
    await dialog.locator("[name=label]").fill("Test " + section);
    if (section === "Titlu" || section === "Subtitlu") {
      await dialog.locator("[name=textro]").fill(section === "Titlu" ? "SEARĂ LA {location}" : "Jucăm **împreună**");
      await dialog.locator("[name=texten]").fill(section === "Titlu" ? "TONIGHT AT {location}" : "Play **together**");
    } else {
      await dialog.locator("input[type=file]").first().setInputFiles("tests/fixtures/custom-event-partner.png");
      if (section === "Premii") await dialog.locator("[name=title0ro]").fill("Premiul nou");
    }
    await button("Salvează configurația").click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText("Test " + section);
    await row.getByRole("button", { name: "Activează" }).click();
    if (section === "Subtitlu") {
      await expect(row.getByRole("button", { name: "Activează" })).toHaveCount(0);
      await expect(row).toContainText("Inactiv pe pagina principală");
      await expect(row).not.toContainText("Pe site");
    } else await expect(row).toContainText("Pe site");
  }
  await home.reload();
  await expect(home.locator("#hero h1")).toHaveText("SEARĂ LA CINCIN");
  await expect(home.locator('link[rel="preload"][as="image"]')).toHaveAttribute("href", await home.locator("#hero img").first().getAttribute("src") as string);
  await expect(home.locator("#hero")).not.toContainText("împreună");
  await expect(home.locator("#prizes")).toContainText("Premiul nou");
  for (const selector of ["#hero img", "header img", "footer img", "#prizes img"]) {
    const image = home.locator(selector).first();
    await expect(image).toHaveAttribute("src", /^\/api\/website\/images\//);
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await expect(home.locator("footer")).toContainText("CinCin • Str. Observatorului 32–34");
  await expect(home.locator("#hero")).toContainText("CinCin");
  await expect(home.locator("#hero")).not.toContainText("QUIZ SĂPTĂMÂNAL LA CINCIN");
  await expect(home.locator("#prizes")).toContainText("la CinCin!");
  await expect(home.locator("#prizes h3").last()).toHaveText("CINCIN");
  await expect(home.locator("body")).not.toContainText("Insomnia");
  for (const network of ["Instagram", "TikTok", "Facebook", "YouTube"]) {
    await expect(home.getByRole("link", { name: network, exact: true })).toHaveAttribute("href", /^https:\/\//);
  }
  await home.getByRole("button", { name: /WhatsApp/ }).click();
  await expect(home).toHaveURL(/\/$/);
  if (multilingual) {
    await home.getByRole("button", { name: "English" }).click();
    await expect(home.locator("#hero h1")).toHaveText("TONIGHT AT CINCIN");
  }
  await home.close();
  await admin(page);
  await website.click();
  page.on("dialog", dialog => dialog.accept());
  for (const section of ["Titlu", "Subtitlu", "Logo", "Premii"]) {
    const row = region(section);
    await expect(row).toContainText("Test " + section);
    await row.getByRole("button", { name: "Configurația anterioară" }).click();
    await row.getByRole("button", { name: "Activează" }).click();
    if (section === "Subtitlu") {
      await expect(row.getByRole("button", { name: "Activează" })).toHaveCount(0);
      await expect(row).toContainText("Inactiv pe pagina principală");
      await expect(row).not.toContainText("Pe site");
    } else await expect(row).toContainText("Pe site");
    await row.getByRole("button", { name: "Configurația următoare" }).click();
    await row.getByRole("button", { name: "Șterge", exact: true }).click();
    await expect(row).toContainText("1 / 1");
  }
});
