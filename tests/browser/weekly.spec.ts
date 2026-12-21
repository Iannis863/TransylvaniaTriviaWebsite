import { test, expect, type Locator, type Page } from "@playwright/test";

const headers = { "x-admin-password": "browser-test-admin", "x-forwarded-for": "192.0.2.128" };
const groups = Array.from({length:4}, (_,i) => ({
  category: "Categorie " + i,
  items: Array.from({length:4}, (_,j) => "C" + i + "X" + j + (!i && !j ? "a".repeat(116) : "")),
}));
const puzzle = {
  wordleWord:"MASCA", globleTarget:"ROU", connectionsGroups:groups,
  timelineEvents:Array.from({length:5}, (_,i) => ({ content:String(i)+"A".repeat(118), year:2000+i })),
  targetPuzzle:{ numbers:[1,2,4], target:7, hint:"Test" },
};
test.beforeEach(async ({page}) => {
  await page.setExtraHTTPHeaders({"x-forwarded-for":"192.0.2.129"});
  const {index} = await (await page.request.post("/__test/games",{data:{}})).json();
  const response = await page.request.put("/api/admin/games/"+index+"?language=ro",{headers,data:puzzle});
  expect(response.ok()).toBe(true);
});
test.afterEach(async ({page}) => {
  await page.request.post("/__test/games",{data:{restore:true}});
});

const games = (page:Page) => page.locator("#games");
async function wordle(page: Page, tap:boolean) {
  const button = (name:string) => games(page).getByRole("button",{name,exact:true});
  const press = async (target:Locator) => tap ? target.tap() : target.click();
  await press(button("Trimite cuvântul"));
  await expect(page.getByText("Cuvânt incomplet").first()).toBeVisible();
  for (const letter of "MASCA") await press(button(letter));
  await press(button("Trimite cuvântul"));
}
const count = (page:Page,n:number) => expect(games(page).getByText(n+" DIN 5 JOCURI COMPLETATE",{exact:true})).toBeVisible();
const noOverflow = async (page:Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);

test("guest plays five games, reloads and replays with one weekly browser", async ({page,isMobile}) => {
  test.setTimeout(90000);
  if (isMobile) {
    await page.setViewportSize({width:320,height:680});
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type:string,...args:any[]) {
        return type.startsWith("webgl") ? null : original.apply(this,[type,...args] as any);
      } as typeof original;
    });
  }
  await page.goto("/#games");
  const area = games(page);
  const tab = (name:string) => area.getByRole("tab",{name,exact:true}).click();
  const press = (name:string) => area.getByRole("button",{name,exact:true}).click();
  const clock = await (await page.request.get("/api/puzzles/week")).json();
  const report = async () => (await (await page.request.get("/api/admin/games/"+clock.weekIndex+"/stats",{headers})).json()).sections[2];
  await tab("Atinge Ținta");
  await expect(area.getByRole("button",{name:"Combină"})).toBeDisabled();
  const initial = await report();
  await tab("Wordle");
  await wordle(page,isMobile);
  await count(page,1);
  await tab("Atinge Ținta");
  for (const n of ["1","2","Adunare","Combină","3","4","Adunare","Combină"]) await press(n);
  await count(page,2);
  await tab("Cronologie");
  const placed = [2];
  const panel = area.getByRole("tabpanel").filter({visible:true});
  for (let i=0;i<4;i++) {
    const event = panel.locator("h3").filter({hasText:/^\dA+/});
    const number = Number((await event.innerText())[0]);
    const choices = panel.getByRole("button",{name:"Plasează Aici"});
    const index = placed.filter(n => n<number).length;
    await noOverflow(page);
    await choices.nth(i===0 ? 1-index : index).click();
    placed.push(number);
  }
  await count(page,3);
  await tab("Conexiuni");
  const submit = panel.getByRole("button",{name:/TRIMITE/});
  for (const group of groups) await press(group.items[0]);
  await submit.click();
  for (const group of groups) {
    for (const item of group.items) await press(item);
    await noOverflow(page);
    await submit.click();
  }
  await count(page,4);
  await tab("Ghicește Țara");
  if (isMobile) await expect(panel.getByText(/Globul 3D nu este disponibil/)).toBeVisible();
  else await expect(panel.locator("canvas").first()).toBeVisible();
  const country = panel.getByLabel("Numele țării");
  await country.fill("Franța");
  await press("Franța");
  await country.fill("România");
  await press("România");
  await count(page,5);
  await area.getByRole("button",{name:/DESCHIDE PERGAMENTUL SECRET/}).click();
  await expect(page.getByRole("dialog").getByText(/Secret din test/)).toBeVisible();
  await page.reload();
  await count(page,5);
  await area.getByRole("button",{name:/Resetează \(0\/5\)/}).click();
  await page.getByRole("button",{name:"Da, resetează"}).click();
  await count(page,0);
  await wordle(page,isMobile);
  await count(page,1);
  await expect.poll(async () => (await report()).finished).toBe(initial.finished+1);
  const after = await report();
  expect(after.starts).toBe(initial.starts+1);
  for (const [i,total] of after.totals.entries()) {
    expect(total.starts).toBe(initial.totals[i].starts+1);
    expect(total.solves).toBe(initial.totals[i].solves+1);
  }
});

test("shared solve reaches a teammate mid-game, admin links work and preview stays isolated", async ({page,browser,isMobile}) => {
  const team = await (await page.request.post("/__test/team",{data:{name:isMobile ? "Replay mobil" : "Replay desktop",userName:"Ana"}})).json();
  const partner = await browser.newPage({baseURL:"http://127.0.0.1:4177"});
  try {
    await partner.request.post("/__test/team",{data:{withoutTeam:true,userName:"Dan"}});
    expect((await partner.request.post("/api/teams/join",{data:{inviteCode:team.inviteCode}})).ok()).toBe(true);
    await Promise.all([page.goto("/#games"),partner.goto("/#games")]);
    await games(partner).getByRole("button",{name:"A",exact:true}).click();
    await wordle(page,isMobile);
    await count(partner,1);
    await partner.reload();
    await count(partner,1);
  } finally { await partner.close(); }
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button",{name:"Autentifică-te",exact:true}).click();
  await expect(page.getByText("Urmează",{exact:true})).toHaveCount(1);
  const card = page.locator("#edition-game-test");
  const weekLink = card.getByRole("button",{name:/Săptămâna jocurilor/});
  await weekLink.click();
  await page.getByRole("button",{name:/Sezonul 1 · Ediția 1/}).click();
  await expect(card.getByLabel("Indiciu în română")).toBeVisible();
  const link = card.getByRole("combobox",{name:/Săptămâna jocurilor/});
  await expect(link).toHaveCount(1);
  await expect(link).toHaveValue("auto");
  expect(await link.evaluate(select => !!(select.compareDocumentPosition(
    document.getElementById("clue-game-test")!
  ) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await weekLink.click();
  await page.getByRole("tab",{name:"Statistici"}).click();
  await expect(page.getByRole("row").filter({hasText:team.name})).toContainText("Ana");
  await noOverflow(page);
  await page.getByRole("button",{name:"Săptămâna anterioară"}).click();
  await expect(page.getByText("Date indisponibile").first()).toBeVisible();
  await page.getByRole("button",{name:"Săptămâna curentă"}).click();
  await page.getByRole("tab",{name:"Jocuri",exact:true}).click();
  const traffic:string[]=[];
  page.on("request",request => {
    if (/puzzles\/play|games\/progress|\/clue/.test(request.url())) traffic.push(request.url());
  });
  await page.getByRole("button",{name:/Previzualizează jocurile/}).click();
  await expect(games(page).getByText(/Previzualizare: săptămâna/)).toBeVisible();
  await wordle(page,isMobile);
  await count(page,1);
  expect(traffic).toEqual([]);
});

test("released places, practice after unlinking, and a future preview", async ({page}) => {
  const hint = "În funcție de cerere, putem suplimenta locurile.";
  const cap = async (data:object) => {
    const response = await page.request.patch("/api/admin/editions/game-test/capacity",{headers,data});
    expect(response.ok()).toBe(true);
    await page.goto("/");
    await page.reload();
    await expect(page.getByText("Mese rezervate",{exact:true})).toBeVisible();
  };
  await cap({mode:"custom",rules:{initial:7,secondAt:5,second:11,thirdAt:9,third:13}});
  await expect(page.getByText("0 / 7",{exact:true}).first()).toBeVisible();
  await expect(page.getByText(hint,{exact:true})).toBeVisible();
  await cap({mode:"fixed",maxTeams:11});
  await expect(page.getByText("0 / 11",{exact:true}).first()).toBeVisible();
  await expect(page.getByText(hint,{exact:true})).toHaveCount(0);
  await expect(games(page).getByRole("button",{name:/STAREA LACĂTULUI/})).toBeVisible();
  const response = await page.request.patch("/api/admin/editions/game-test/game-week",{headers,data:{index:null}});
  expect(response.ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(games(page).getByText(/doar pentru antrenament/)).toBeVisible();
  await expect(games(page).getByRole("button",{name:/STAREA LACĂTULUI/})).toHaveCount(0);
  const {weekIndex} = await (await page.request.get("/api/puzzles/week")).json();
  const changes:string[] = [];
  page.on("request",r => {
    if (/puzzles\/play|games\/progress|\/clue/.test(r.url())) changes.push(r.url());
  });
  for (const index of [weekIndex+3,weekIndex-1]) {
    await page.evaluate(index => sessionStorage.setItem("admin_preview_week",String(index)),index);
    await page.reload();
    await expect(games(page).getByText(/Previzualizare: săptămâna/)).toBeVisible();
    await games(page).getByRole("button",{name:"A",exact:true}).click();
    await expect(games(page).getByRole("button",{name:/STAREA LACĂTULUI/})).toHaveCount(0);
  }
  expect(changes).toEqual([]);
});

test.describe("public game language", () => {
  test.use({locale:"en-US",timezoneId:"America/Los_Angeles"});

  test("English preferences and admin previews cannot switch public games", async ({page}) => {
    await page.addInitScript(() => {
      for (const key of ["language","i18nextLng","tt_language","admin_preview_language"]) {
        localStorage.setItem(key,"en");
        sessionStorage.setItem(key,"en");
      }
    });
    const {weekIndex} = await (await page.request.get("/api/puzzles/week")).json();
    await page.goto("/admin");
    await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
    await expect(page.locator("button[lang]")).toHaveCount(0);
    await page.getByRole("button",{name:"Autentifică-te",exact:true}).click();
    await page.getByRole("button",{name:"Jocuri",exact:true}).click();
    await page.getByLabel("Limba jocurilor").selectOption("en");
    const english = await (await page.request.get("/api/admin/games/"+weekIndex+"?language=en",{headers})).json();
    await expect(page.locator("input[name=word]")).toHaveValue(english.wordleWord);
    await page.getByRole("button",{name:/Previzualizează jocurile/}).click();
    await expect(games(page).getByRole("tab",{name:"Wordle",exact:true})).toBeVisible();
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole("button",{name:"English",exact:true}).click();
    await expect(page.locator("html")).toHaveAttribute("lang","en");
    await page.evaluate(index => sessionStorage.setItem("admin_preview_week",String(index)),weekIndex);
    for (const preview of [true,false]) {
      const loaded = page.waitForResponse(response => response.url().includes("/api/puzzles/content/"));
      if (preview) await page.goto("/?language=en#games");
      else await page.reload();
      const content = await (await loaded).json();
      expect(content.language).toBe("ro");
      expect(content.wordleWord).toBe("MASCA");
      await expect(page.locator("html")).toHaveAttribute("lang","ro");
      await expect(page.locator("button[lang]")).toHaveCount(0);
      await expect(games(page).getByRole("tab",{name:"Ghicește Țara",exact:true})).toBeVisible();
      if (preview) await page.evaluate(() => sessionStorage.removeItem("admin_preview_week"));
    }
  });
});
