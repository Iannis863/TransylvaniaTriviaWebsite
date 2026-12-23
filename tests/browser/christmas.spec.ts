import { test, expect, type Page } from "@playwright/test";
import { opens, cutoff } from "../../shared/christmas";

// Exercise hit testing against the animated halo behind the homepage logo.
// Include the rules popup and direct API calls in this fixture's loopback client.
test.use({ reducedMotion: "no-preference", extraHTTPHeaders: { "x-forwarded-for": "192.0.2.212" } });

async function expectChristmasLogo(page: Page) {
  const logo = page.locator('img[src="/logo-christmas.webp"]');
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
}

async function openForm(page: Page) {
  const submitted: Record<string, unknown>[] = [];
  await page.route("**/api/christmas", async (route) => {
    const post = route.request().method() === "POST";
    if (post) submitted.push(route.request().postDataJSON());
    await route.fulfill({ json: post ? { accepted: true } : { phase: "open", now: opens, count: 25 } });
  });
  return submitted;
}
test("private preview, disabled entry and protected reads and mutations", async ({ page }) => {
  for (const path of ["", "/export"])
    expect((await page.request.get("/api/admin/christmas" + path)).status()).toBe(401);
  expect((await page.request.post("/api/admin/christmas", { data: { action: "enable" } })).status()).toBe(401);
  const status = await page.request.get("/api/christmas?preview=true&now=" + opens);
  expect((await status.json()).phase).toBe("disabled");
  expect(status.headers()["cache-control"]).toContain("no-store");
  await page.goto("/pariudecraciun?preview=1");
  await expect(page.getByText("Concursul nu este activ.")).toBeVisible();
  await page.goto("/");
  await expect(page.locator("#hero h1")).toBeVisible();
  await expect(page.getByRole("link", { name: /Pariul de Crăciun/ })).toHaveCount(0);
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button", { name: "Autentifică-te", exact: true }).click();
  await page.getByRole("button", { name: "Pariul de Crăciun" }).click();
  await page.getByText("Previzualizare activă").click();
  await expectChristmasLogo(page);
  await expect(page.getByRole("group", { name: "Limba site-ului" })).toHaveCount(0);
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });
  await page.locator("#account").fill("fictional");
  await page.locator("#guess").fill("1");
  await page.locator("#accept").check();
  await page.getByText("Verifică răspunsul").click();
  await page.getByText("Plasează pariul").click();
  await expect(page.getByText("Estimarea ta — 1 participare.")).toBeVisible();
  expect(posts).toEqual([]);
});
test("homepage preserves source and registration at phone and desktop sizes", async ({ page }, info) => {
  const submitted = await openForm(page);
  for (const width of info.project.name === "mobile" ? [320, 390, 430] : [1280, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : width === 1280 ? 800 : 900 });
    await page.goto("/?src=tiktok");
    const link = page.getByRole("link", { name: /Pariul de Crăciun/ });
    await expect(link).toBeInViewport();
    await expect(link).toHaveAttribute("href", "/pariudecraciun?src=tiktok");
    const register = page.locator("#hero .gold-btn");
    await expect(register).toBeInViewport();
    await page.evaluate(() => document.fonts.ready);
    const dimensions = await link.boundingBox();
    const target = await register.boundingBox();
    expect(dimensions!.height).toBe(target!.height);
    expect(Math.abs(dimensions!.width - target!.width)).toBeLessThan(5);
    await link.click();
    await expectChristmasLogo(page);
    await expect(page.getByText("25 înscrieri înregistrate")).toBeVisible();
    await expect(page.getByRole("timer")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await page.locator("#account").fill("https://example.test");
  await page.getByText("Verifică răspunsul").click();
  await expect(page.locator("#account")).toBeFocused();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.locator("#account").fill("x");
  await page.locator("#guess").fill("0");
  await page.getByText("Verifică răspunsul").click();
  await expect(page.locator("#guess")).toBeFocused();
  await page.locator("#guess").fill("20");
  await page.getByText("Verifică răspunsul").click();
  await expect(page.locator("#accept")).toBeFocused();
  await expect(page.getByRole("alert")).toHaveText("Citește și acceptă regulamentul concursului pentru a participa.");
  await expect(page.getByRole("checkbox").nth(1)).toHaveAccessibleDescription(
    "Opțional. Poți câștiga și fără acordul privind publicarea numelui de utilizator. Îl poți retrage oricând prin mesaj privat sau e-mail.",
  );
  const newTab = page.waitForEvent("popup");
  await page.getByText("Cum folosim datele tale").click();
  const rules = await newTab;
  await expect(rules.locator("#date-personale")).toBeInViewport();
  await expect(rules.getByRole("heading", { level: 2 })).toHaveCount(11);
  const singleEntry = rules.getByRole("heading", { name: /^5\./ }).locator("xpath=following-sibling::p[1]");
  await expect(singleEntry.locator("strong")).toHaveText("Ai o singură încercare!");
  await expect(singleEntry).toContainText(
    "Dacă participi de mai multe ori, inclusiv de pe platforme diferite, luăm în considerare doar prima înscriere validă.",
  );
  await rules.close();
  await expect(page.locator("#guess")).toHaveValue("20");
  await page.locator("#accept").check();
  await page.getByText("Verifică răspunsul").click();
  expect(submitted).toHaveLength(0);
  await page.getByText("Plasează pariul").click();
  await expect(page.getByText("Estimarea ta — 20 de participări.")).toBeVisible();
  expect(submitted).toMatchObject([{ platform: "instagram", optIn: false, source: "tiktok" }]);
  for (const [name, url] of Object.entries({
    Instagram: "https://www.instagram.com/transilvaniatrivia/",
    TikTok: "https://www.tiktok.com/@transilvaniatrivia",
    Facebook: "https://www.facebook.com/share/1FXymR7dqs/?mibextid=wwXIfr",
  })) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", url);
  }
});
test("shared device, allowlist, private success and public deadlines", async ({ page }) => {
  const submitted = await openForm(page);
  for (const src of ["instagram", "fake"]) {
    await page.goto("/pariudecraciun?src=" + src);
    await expect(page.locator("#guess")).toHaveValue("");
    await page.getByText("Facebook", { exact: true }).click();
    await page.locator("#account").fill("test.account");
    await page.locator("#guess").fill("101");
    await page.locator("#accept").check();
    await page.getByText("Verifică răspunsul").click();
    await page.getByText("Plasează pariul").click();
    await expect(page.getByText("Estimarea ta — 101 participări.")).toBeVisible();
  }
  expect(submitted.map((x) => x.source)).toEqual(["instagram", "unknown"]);
  expect(submitted[0].receipt).not.toEqual(submitted[1].receipt);
  await page.route("**/api/christmas", (route) =>
    route.fulfill({
      json: {
        phase: "provisional",
        now: cutoff,
        reference: "1000",
        updated: cutoff,
        winners: [
          {
            place: 1,
            handle: "***",
            platform: "instagram",
            estimate: "990",
            published: cutoff,
            deadline: cutoff + 172800000,
            award: "10 lei",
          },
        ],
      },
    }),
  );
  await page.reload();
  await expect(page.getByText(/Anunț · 26 dec\..*2026.*00:00:00.*Termen · 28 dec\./)).toBeVisible();
  await expect(page.locator("#guess")).toHaveCount(0);
});
