import { test, expect } from "@playwright/test";
import { getCurrentOrNextEdition } from "../../shared/schedule";
import { artwork, initialLogos, logoUrl } from "../../shared/logos";
import { resolveLogo } from "../../server/logos";
test.use({ timezoneId:"America/Los_Angeles", extraHTTPHeaders:{ "x-forwarded-for":"192.0.2.196" } });

const samples = [
  ["2027-01-05","Logo"], ["2026-12-28","craciun"], ["2027-01-20","finala"],
  ["2027-02-10","valentines"], ["2027-04-26","paste"], ["2027-10-25","halloween"],
  ["2027-11-29","ziua-nationala"], ["2027-12-25","craciun"]
] as const;

test("one server-selected artwork, constant CTA, timer and tab resume", async ({page,isMobile}) => {
  let day = "2027-01-05", delay: number | undefined;
  await page.route("**/api/schedule/current", async route => {
    const response = await route.fetch();
    expect(response.headers()["cache-control"]).toContain("no-store");
    const data = await response.json();
    const now = new Date(day+"T12:00+02:00");
    const { currentEdition, eventDate, editionNumber, formattedTime } = getCurrentOrNextEdition(now);
    Object.assign(data,{currentEdition,eventDate:eventDate.toISOString(),editionNumber,formattedTime});
    data.website.logo = resolveLogo(initialLogos, undefined, "", +now).current.src;
    data.logoRefresh = delay;
    await route.fulfill({ json:data });
  });
  const images: string[] = [];
  page.on("request", r => { if (/\/(logos\/|logo-)/.test(r.url())) images.push(new URL(r.url()).pathname); });
  const hero = page.locator("#hero img");
  await page.clock.setFixedTime(new Date("2026-12-28T10:00Z"));
  for (const [width,height] of isMobile ? [[375,667],[390,844]] : [[1440,900]]) {
    await page.setViewportSize({width,height});
    let position: number|undefined;
    for (const [date, id] of samples) {
      day = date;
      images.length=0;
      await page.goto("/");
      await expect(hero).toHaveAttribute("src",logoUrl(id));
      await hero.evaluate((img:HTMLImageElement)=>img.decode());
      expect([...new Set(images)]).toEqual([logoUrl(id).split("?")[0]]);
      const cta = (await page.locator("#hero .gold-btn").boundingBox())!;
      if (date !== "2027-12-25") await page.screenshot({path:test.info().outputPath(id+"-"+width+".png")});
      expect.soft(cta.y+cta.height,String(width)).toBeLessThanOrEqual(height);
      position ??= cta.y;
      expect(cta.y).toBe(position);
      if (width !== 375 && (id === "Logo" || date === "2026-12-28")) {
        // Compare with the untouched archive at the same size, position and background.
        const raw = "**/logos/" + id + ".webp*";
        await page.route(raw, route => route.fulfill({ path:"assets/source/seasonal/" + id + ".webp" }));
        await page.reload();
        await hero.evaluate((img:HTMLImageElement) => img.decode());
        expect((await page.locator("#hero .gold-btn").boundingBox())!.y).toBe(position);
        await page.screenshot({path:test.info().outputPath(id+"-before-"+width+".png")});
        await page.unroute(raw);
      }
    }
  }
  delay=1200;
  await page.reload();
  await expect(hero).toHaveAttribute("src",logoUrl("craciun"));
  day="2028-01-02"; delay=undefined;
  await expect(hero).toHaveAttribute("src",logoUrl("Logo"));
  day="2028-02-10";
  await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await expect(hero).toHaveAttribute("src",logoUrl("valentines"));
});

test("protected local preview leaves the public logo unchanged",async({page,isMobile})=>{
  const publicLogo = async () => (await (await page.request.get("/api/schedule/current")).json()).website.logo;
  const before = await publicLogo();
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button",{name:"Autentifică-te",exact:true}).click();
  await page.getByRole("button",{name:"Website",exact:true}).click();
  await page.getByText("Calendar și previzualizare").click();
  await page.getByLabel("Dată și oră pentru simulare").fill("2027-01-21T00:00");
  await page.getByRole("button",{name:"Previzualizează",exact:true}).click();
  await expect(page.getByText("Simulare · Finală")).toBeVisible();
  const panel = page.getByRole("region",{name:"Logo-uri",exact:true});
  if (!isMobile) await panel.screenshot({path:test.info().outputPath("admin.png")});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  for (const [date, id] of samples) {
    await page.getByLabel("Dată și oră pentru simulare").fill(date+"T12:00");
    await page.getByRole("button",{name:"Previzualizează",exact:true}).click();
    const image = panel.getByRole("status").getByRole("img", {name:artwork[id]});
    await expect(image).toHaveAttribute("src", logoUrl(id));
    await image.evaluate((img: HTMLImageElement) => img.decode());
  }
  expect(await publicLogo()).toBe(before);
});

test("missing artwork, reduced viewport, map and keyboard navigation", async ({ page }) => {
  await page.setViewportSize({width:375, height:560});
  await page.route("**/api/schedule/current", async route => {
    const data = await (await route.fetch()).json();
    data.website.logo = logoUrl("halloween");
    await route.fulfill({ json:data });
  });
  await page.route("**/logos/halloween.webp*", route => route.fulfill({status:404}));
  await page.goto("/");
  const hero = page.locator("#hero");
  await expect(hero.locator("img")).toHaveAttribute("src", logoUrl("Logo"));
  await expect(hero.locator("img")).toHaveAttribute("alt","Transilvania Trivia");
  const map = hero.getByRole("link",{name:/Google Maps/});
  await expect(map).toHaveText("Str. Observatorului 32–34, Cluj-Napoca");
  const target = new URL((await map.getAttribute("href"))!);
  expect(target.hostname).toBe("www.google.com");
  expect(target.searchParams.get("query")).toBe("CinCin, Str. Observatorului 32-34, Cluj-Napoca, Romania");
  const register = hero.locator(".gold-btn");
  await expect(register).toBeInViewport({ratio:1});
  await register.click();
  const form = page.locator("#registration form");
  const name = form.getByLabel("Nume Echipă *");
  await name.focus();
  await page.setViewportSize({width:375,height:330});
  for (const input of [name,form.getByLabel("Nume Căpitan *"),form.getByLabel("Adresă Email")]) {
    await expect(input).toBeFocused();
    await input.scrollIntoViewIfNeeded();
    await expect(input).toBeInViewport({ratio:1});
    expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Tab");
  }
  const submit = form.locator("button[type=submit]");
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport({ratio:1});
});
