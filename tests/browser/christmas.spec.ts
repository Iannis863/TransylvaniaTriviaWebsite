import { test, expect } from "@playwright/test";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "192.0.2.212" } });
test("stale campaign pages, unlisted closeout and ordinary admin fallback", async ({page}) => {
  expect((await page.request.post("/api/christmas", {data: {estimate:"1000"}})).status()).toBe(410);
  expect((await page.request.get("/api/admin/christmas")).status()).toBe(401);
  expect((await page.request.post("/api/admin/christmas", {data:{action:"final"}})).status()).toBe(401);
  const result = await page.goto("/pariudecraciun?src=tiktok&preview=1");
  expect(result?.headers()["x-robots-tag"]).toContain("noindex");
  await expect(page.locator("form")).toHaveCount(0);
  await page.getByText("Regulament",{exact:true}).click();
  await expect(page.locator("h2")).toHaveCount(11);
  const requests: string[] = [];
  page.on("request", req => { if (/\/api\/(admin\/)?christmas/.test(req.url())) requests.push(req.url()); });
  await page.goto("/?src=tiktok");
  await expect(page.locator("#hero .gold-btn")).toBeVisible();
  await expect(page.locator('a[href*="pariudecraciun"]')).toHaveCount(0);
  const login = async (path:string) => {
    await page.goto(path);
    await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
    await page.getByRole("button",{name:"Autentifică-te",exact:true}).click();
  };
  await login("/admin?tab=christmas#christmas");
  await expect(page.getByRole("button",{name:"Sezoane & Ediții"})).toBeVisible();
  await expect(page.getByText("Pariul de Crăciun")).toHaveCount(0);
  expect(requests).toEqual([]);
  await login("/admin/inchidere-2026");
  await expect(page.getByText("Pariul de Crăciun")).toBeVisible();
  await expect(page.getByText("Fără conexiune la baza de date.")).toBeVisible();
  await expect(page.getByText(/Previzualizare activă|Plasează pariul/)).toHaveCount(0);
});
