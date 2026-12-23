import { test, expect } from "@playwright/test";

for (const waiting of [false, true]) test("private booking, safe default and " + (waiting ? "withdrawal" : "cancellation"), async ({ page, isMobile, baseURL }) => {
  const { token } = await (await page.request.post("/__test/booking", { data: { waiting } })).json();
  expect(token).toBeTruthy();
  const url = "/api/rezervare#" + token;
  const requests: string[] = [];
  page.on("request", r => requests.push(r.url()));
  await page.goto(url);
  await expect(page.getByRole("heading")).toContainText("Echipa <Test>");
  await expect(page).toHaveURL(baseURL + "/api/rezervare");
  await expect(page.locator("#status")).toContainText(waiting ? "Pe lista de așteptare" : "Rezervare confirmată");
  await expect(page.locator("#rule")).toContainText("19:00");
  await page.getByLabel("Număr de jucători").selectOption("6");
  await page.getByRole("button", { name: "Salvează modificările" }).click();
  await expect(page.locator("#msg")).toHaveText("Modificările au fost salvate.");
  await expect(page.locator("#fee")).toContainText("60 lei");
  const remove = page.getByRole("button", { name: waiting ? "Retrage înscrierea" : "Anulează rezervarea" });
  for (const width of (isMobile ? [320, 390, 430] : [1440])) {
    await page.setViewportSize({ width, height: 760 });
    await remove.click();
    await expect(page.getByRole("button", { name: /Păstrează/ })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector("dialog")!.scrollWidth <= document.querySelector("dialog")!.clientWidth)).toBeTruthy();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await remove.click();
  await page.getByRole("button", { name: /Confirmă / }).click();
  await expect(page.locator("#msg")).toHaveText(waiting ? "Înscrierea a fost retrasă." : "Rezervarea a fost anulată.");
  await page.goto("about:blank");
  await page.goto(url);
  await expect(page.locator("#msg")).toContainText("Linkul nu mai este valabil");
  await expect(page.getByRole("heading")).toHaveCount(0);
  expect(requests.every(path => path.startsWith(baseURL + "/api/rezervare") && !path.includes(token))).toBeTruthy();
});

test("an early event closes at its own start",async({page})=>{
  const {token}=await (await page.request.post("/__test/booking",{data:{early:true}})).json();
  await page.goto("/api/rezervare#"+token);
  await expect(page.locator("#rule")).toContainText("până la începerea quizului");
  await expect(page.locator("#end")).toContainText("17:00");
});
