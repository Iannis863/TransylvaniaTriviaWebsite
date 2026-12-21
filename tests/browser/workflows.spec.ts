import { multilingual } from './languages';
import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", route => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": "192.0.2.92" } }));
});

test("six navigation links, team account access, and bilingual accordion rules", async ({ page, isMobile }) => {
  await page.request.post("/__test/team", { data: { name: "Team menu " + Date.now() } });
  await page.goto("/");
  const header = page.locator("header");
  if (isMobile) await header.getByRole("button", { name: "Deschide meniul" }).click();
  const nav = page.locator(isMobile ? "#mobile-navigation nav" : "header nav");
  const labels = ["Eveniment", "Înscrieri", "Jocuri", "Clasament", "Premii & Locație", "Cum se joacă?"];
  await expect(nav.getByRole("button")).toHaveCount(labels.length);
  for (const [index, label] of labels.entries()) await expect(nav.getByRole("button").nth(index)).toHaveAccessibleName(label);
  if (isMobile) await page.locator("#mobile-navigation").getByRole("button", { name: "Echipa Mea" }).click();
  else {
    await header.getByRole("button", { name: "Contul Meu" }).click();
    await page.getByRole("menuitem", { name: "Echipa Mea" }).click();
  }
  await expect(page).toHaveURL(/\/echipa$/);
  await expect(page.locator("#team h2")).toContainText("TEAM MENU");
  await page.getByRole("link", { name: "Înapoi la pagina principală" }).click();
  await expect(page.locator("#team")).toHaveCount(0);
  const rules = page.locator("#rulebook");
  await expect(rules.locator("details")).toHaveCount(7);
  await expect(rules.locator("details[open], [role=tab]")).toHaveCount(0);
  await expect(rules).not.toContainText("Validator");
  await rules.locator("summary").nth(3).click();
  await expect(rules.getByText("Prima abatere:")).toBeVisible();
  if (multilingual) {
    await page.getByRole("button", { name: "English" }).click();
    await expect(rules.getByText("How to play", { exact: true })).toBeVisible();
    await expect(rules.locator("summary").nth(3)).toHaveText("Phones and fair play");
  }
});

test("season editor, game overrides and email templates survive a reload", async ({ page, isMobile }) => {
  const name = "Winter " + Date.now();
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button", { name: "Autentifică-te", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Creează sezon" }).click();
  await page.getByLabel("Numele sezonului").fill(name);
  await page.getByRole("button", { name: "Creează sezon", exact: true }).click();
  await expect(page.locator("select option:checked")).toContainText(name);
  await page.locator("summary").filter({ hasText: "Capacitatea sezonului" }).click();
  await page.getByLabel("Capacitate inițială").fill("8");
  await page.getByLabel("Pragul pentru etapa 2").fill("7");
  await page.getByRole("button", { name: "Salvează capacitatea sezonului" }).click();
  await expect(page.getByText("Capacitate actualizată")).toBeVisible();
  await page.locator("summary").filter({ hasText: "Capacitatea sezonului" }).click();
  await page.locator("summary").filter({ hasText: "Adaugă ediție" }).click();
  const date = isMobile ? "2030-10-25T18:45" : "2030-10-24T18:45";
  await page.locator("details input[type=datetime-local]").fill(date);
  await page.getByLabel("Indiciu în română").fill("Pictori");
  await page.getByRole("button", { name: "Adaugă ediție", exact: true }).click();
  const edition = page.getByRole("button", { name: /Runda 4: Pictori/ });
  await expect(edition).toContainText("0/8");
  await expect(edition).toHaveAttribute("aria-expanded", "true");
  const mode = page.getByRole("combobox", { name: "Capacitatea ediției", exact: true });
  await mode.selectOption("custom");
  const editor = page.locator("form").filter({ has: mode });
  await editor.getByLabel("Capacitate inițială").fill("9");
  await editor.getByRole("button").click();
  await expect(edition).toContainText("0/9");
  await mode.selectOption("fixed");
  await editor.getByLabel("Număr maxim de echipe").fill("18");
  await editor.getByRole("button").click();
  await expect(edition).toContainText("0/18");
  await mode.selectOption("custom");
  await expect(editor.getByLabel("Capacitate inițială")).toHaveValue("9");
  await mode.selectOption("season");
  await editor.getByRole("button").click();
  await expect(edition).toContainText("0/8");
  await expect(page.getByRole("button", { name: "Teme Propuse" })).toHaveCount(0);
  await page.getByRole("button", { name: "Website" }).click();
  await expect(page.getByRole("heading", { name: "Website" })).toBeVisible();
  await page.getByRole("button", { name: "Sezoane & Ediții", exact: true }).click();
  await page.getByRole("button", { name: "Clasament", exact: true }).click();
  await expect(page.locator("#leaderboard-file")).toBeVisible();
  await page.getByRole("button", { name: "Jocuri", exact: true }).click();
  await page.locator("input[name=word]").fill("CLOUD");
  await page.locator("input[name=target]").fill("6");
  for (const [i,n] of ["1","2","3"].entries()) await page.locator("input[name=numbers]").nth(i).fill(n);
  await page.getByRole("button", { name: "Salvează jocurile" }).click();
  await expect(page.getByText("Jocuri salvate")).toBeVisible();
  await page.getByRole("button", { name: "Emailuri", exact: true }).click();
  await page.locator("input[name=subject]").fill("Salut {team}");
  await page.getByRole("button", { name: "Salvează șablonul" }).click();
  await expect(page.getByText("Șablon salvat")).toBeVisible();
  await expect(page.getByText(/Subiect: Salut Echipa Exemplu/)).toBeVisible();
  await page.reload();
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button", { name: "Autentifică-te", exact: true }).click();
  await expect(page.locator("option").filter({ hasText: name })).toHaveCount(1);
  await page.getByRole("button", { name: "Jocuri", exact: true }).click();
  await expect(page.locator("input[name=word]")).toHaveValue("CLOUD");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.goto("/");
  await page.getByRole("button", { name: "CALENDARUL SEZOANELOR", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("dialog").locator("time")).toHaveCount(1);
  await expect(page.getByRole("dialog").getByText("18:45", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("Max 8");
});

test("admin groups people under their teams and separates unaffiliated accounts", async ({ page }) => {
  const name = "Directory " + Date.now();
  await page.request.post("/__test/team", { data: { name: "W".repeat(90), userName: "X".repeat(80) } });
  await page.request.post("/__test/team", { data: { name, userName: "Captain " + name } });
  await page.request.post("/__test/team", { data: { withoutTeam: true, userName: "Solo " + name } });
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button", { name: "Autentifică-te", exact: true }).click();
  await page.getByRole("button", { name: "Echipe & Concurenți", exact: true }).click();
  const team = page.getByText(name, { exact: true }).locator("../../../..");
  await expect(team.getByText("Captain " + name, { exact: true })).toBeVisible();
  await expect(team).not.toContainText("Solo " + name);
  await expect(page.getByRole("heading", { name: "Fără echipă" }).locator("xpath=following-sibling::div").getByText("Solo " + name, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: "Seasons & Editions", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Teams & Contestants", exact: true })).toBeVisible();
});
