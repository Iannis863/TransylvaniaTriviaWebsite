import { test, expect, type Locator, type Page } from "@playwright/test";

const panels = ["Echipe și înscrieri", "Desfășurarea quizului", "Punctaj și departajare",
  "Telefoane și fair-play", "Runda Aleasă", "Clasamentul sezonului", "Premii"];

async function schedule(page: Page) {
  const data = await (await page.request.get("/api/schedule/current")).json();
  data.eventDate = new Date(Date.now() + 86400000).toISOString();
  data.isFull = false;
  await page.route("**/api/schedule/current", route => route.fulfill({ json: data }));
  return data;
}

async function clearOfHeader(target: Locator) {
  await expect.poll(() => target.evaluate(el => Math.abs(el.getBoundingClientRect().top - 100))).toBeLessThan(2);
}

test("five rounds, one wager and seven keyboard-accessible panels preserve the rules", async ({page,isMobile}) => {
  await schedule(page);
  await page.goto("/#rulebook");
  const rules = page.locator("#rulebook");
  const rounds = rules.locator("ol").first().locator(":scope > li");
  await expect(rounds).toHaveCount(5);
  for (let i=0; i<5; i++) {
    await expect(rounds.nth(i).getByText("R"+(i+1),{exact:true})).toBeVisible();
    await expect(rounds.nth(i)).toContainText("JOKER APLICABIL");
    if (i !== 2) await expect(rounds.nth(i)).toContainText("1 punct / răspuns corect");
  }
  await expect(rounds.nth(1)).toContainText("cel puțin jumătate din echipe");
  await expect(rounds.nth(2)).toContainText("0,5/melodie & 0,5/artist");
  await expect(rounds.nth(2)).toContainText("este suficient să numiți unul");
  await expect(rounds.nth(4)).not.toContainText("ultimul loc");
  await expect(rules.getByRole("heading",{name:/^pariul$/i})).toHaveCount(1);
  await expect(rules.getByText("P",{exact:true})).toHaveCount(0);
  await expect(rules.getByText(/Ați estimat 7 puncte.*15 puncte în rundă/)).toHaveCount(1);
  await expect(rules.getByText(/20 de puncte bonus, pentru un total de 30/)).toHaveCount(1);
  const bet = rules.locator("#pariul");
  await expect(bet).toContainText("între 2 și 20 de puncte");
  await expect(bet).toContainText(/50 de puncte și pariați 10.*60 de puncte.*40/);
  const summaries = rules.locator("summary");
  await expect(summaries).toHaveText(panels);
  for (const summary of await summaries.all()) {
    await summary.focus();
    await page.keyboard.press("Enter");
  }
  await expect(rules.locator("details[open]")).toHaveCount(7);
  const timeline = rules.locator("details ol");
  await expect(timeline.locator("li")).toHaveText(["Rundele 1–3","Pauză de 15 minute","Rundele 4–5","Pauză de 10 minute","Pariul","Premiere"]);
  const panel = (index:number) => rules.locator("details").nth(index);
  await expect(panel(1)).toContainText("în sensul acelor de ceasornic");
  await expect(panel(1)).toContainText("După fiecare pauză afișăm clasamentul parțial");
  await expect(panel(2)).toContainText("Punctajele ediției rămân neschimbate.");
  await expect(panel(2)).not.toContainText("cinci întrebări");
  await expect(panel(5)).toContainText("toate cele cinci întrebări numerice");
  for (const phrase of ["mesaj urgent","în mijlocul mesei","un avertisment","toate punctele din runda curentă",
    "toate punctele din ediția respectivă","indiferent de avertismentele anterioare","penultimul loc"]) {
    await expect(panel(3)).toContainText(phrase);
  }
  for (const phrase of ["în aceeași seară","în același sezon","ultimul cuvânt","aleg organizatorii","Anunțăm tema pe loc","Telefoane și fair-play"]) {
    await expect(panel(4)).toContainText(phrase);
  }
  await page.evaluate(()=>document.fonts.ready);
  for (const width of isMobile ? [320,390,430] : [1024,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await rules.evaluate(el => document.documentElement.scrollWidth <= innerWidth+1 &&
      [...el.querySelectorAll("ol, li, summary, button")].every(node => node.scrollWidth <= node.clientWidth+1))).toBe(true);
    await expect(rules.getByRole("button",{name:"Înscrie-ți echipa",exact:true})).toBeVisible();
  }
  await timeline.getByRole("link",{name:"Pariul"}).press("Enter");
  await expect(page).toHaveURL(/#pariul$/);
  await clearOfHeader(bet);
});

test("final invitation preserves the guest draft and follows registration availability", async ({page,isMobile})=>{
  const data = await schedule(page);
  if (isMobile) await page.setViewportSize({width:320,height:750});
  const writes:string[] = [];
  page.on("request", r=>{ if(r.method()==="POST" && /registrations|auth/.test(r.url())) writes.push(r.url()); });
  await page.goto("/");
  const target = page.locator("#registration");
  const field = target.getByLabel("Nume Echipă *",{exact:true});
  await field.fill("Echipa din formular");
  const rules = page.locator("#rulebook");
  const invitation = rules.getByRole("button",{name:"Înscrie-ți echipa",exact:true});
  await expect(rules.getByText("Gata de primul quiz?")).toBeVisible();
  await expect(rules.locator("details button")).toHaveCount(0);
  await invitation.focus();
  await page.keyboard.press("Enter");
  await clearOfHeader(target);
  await expect(target).toBeFocused();
  await expect(field).toHaveValue("Echipa din formular");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  data.isFull = true;
  await page.reload();
  await rules.getByRole("button",{name:/Intră pe lista de așteptare/i}).click();
  await clearOfHeader(target);
  await expect(target.locator("h2")).toHaveText("LISTA DE AȘTEPTARE");
  data.eventDate = new Date(Date.now() - 60000).toISOString();
  await page.reload();
  await expect(target).toContainText("s-au închis");
  await expect(rules.locator("summary")).toHaveCount(7);
  await expect(rules.getByRole("button")).toHaveCount(0);
  data.noUpcoming = true;
  await page.reload();
  await expect(target).toContainText("Nu sunt programate ediții noi.");
  await expect(rules.locator("summary")).toHaveCount(7);
  await expect(rules.getByRole("button")).toHaveCount(0);
  expect(writes).toEqual([]);
});
