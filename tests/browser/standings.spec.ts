import { test, expect } from "@playwright/test";
import type { PublicLeaderboard } from "../../shared/leaderboard";

const longName = "Echipa " + "M".repeat(90);
function fixture(teamId: string|null = null): PublicLeaderboard {
  return {
    currentSeasonId:"2026-s1",
    seasons:[
      {id:"2026-s2",number:2,startYear:2026,updatedAt:"2027-02-03T11:00:00Z",editions:[{number:1,eventDate:"2027-02-02T18:00:00Z"}]},
      {id:"2026-s1",number:1,startYear:2026,updatedAt:"2026-12-03T22:30:00Z",editions:[
        {number:1,eventDate:"2026-10-06T17:00:00Z"},{number:2,eventDate:"2026-10-13T17:00:00Z"},{number:9,eventDate:"2026-12-02T18:00:00Z"},
      ]},
    ],
    rows:[
      {id:"a",teamId,name:longName,scores:{"2026-s1:e1":5625,"2026-s1:e9":0,"2026-s2:e1":9500},total:15125},
      {id:"b",teamId:null,name:"Hingherii",scores:{"2026-s1:e2":5625},total:5625},
      {id:"c",teamId:null,name:"Hingherii 2",scores:{"2026-s1:e9":0},total:0},
    ],
  };
}

test("season totals fit phones and expand by keyboard, with dates, absences and real zero scores",async ({page,isMobile})=>{
  const data = fixture();
  await page.route("**/api/leaderboard", route => route.fulfill({json:data}));
  await page.goto("/#leaderboard");
  const board = page.locator("#leaderboard");
  await expect(board.locator("#leaderboard-season")).toHaveValue("2026-s1");
  await expect(board.locator("#leaderboard-edition")).toHaveValue("all");
  await expect(board.getByText(/Ultima ediție publicată/)).toContainText("Ediția 9");
  await expect(board.getByText(/Ultima ediție publicată/)).toContainText(/4 dec.*2026/);
  await expect(board.getByText("Echipa ta")).toHaveCount(0);
  await expect(board.locator("tbody tr td:first-child")).toHaveText(["1","1","3"]);
  const row = board.getByRole("row").filter({hasText:longName});
  await expect(row.locator("td").last()).toHaveText("56,25");
  for (const width of isMobile ? [320,390,430] : [1440]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>document.fonts.ready);
    const headers = board.getByRole("columnheader");
    await expect(headers).toHaveText(isMobile ? ["Loc","Echipă","Puncte"] : ["Loc","Echipă","Ediția 1","Ediția 2","Ediția 9","Total"], {useInnerText:true});
    if (isMobile) {
      const toggle = row.getByRole("button",{name:longName});
      await toggle.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded","true");
      await expect(board.locator("dd")).toHaveText(["56,25","—","0"]);
      await expect(board.locator("dt")).toHaveText([/Ediția 1 · 6 oct/,/Ediția 2 · 13 oct/,/Ediția 9 · 2 dec/]);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
    expect(await board.getByRole("region").evaluate(el=>el.scrollWidth <= el.clientWidth+1)).toBe(true);
    await board.screenshot({path:"/private/tmp/tt-board-"+width+".png"});
    if (isMobile) {
      const toggle = row.getByRole("button",{name:longName});
      await toggle.press("Space");
      await expect(toggle).toHaveAttribute("aria-expanded","false");
      await expect(board.locator("dd")).toHaveCount(0);
    }
  }
  await board.getByRole("link",{name:"Vezi regulile de departajare"}).click();
  const rules = page.locator("#season-rules");
  await expect(rules).toHaveAttribute("open","");
  await expect(rules.locator("summary")).toBeFocused();
  await expect.poll(()=>rules.evaluate(el=>Math.abs(el.getBoundingClientRect().top-100))).toBeLessThan(2);
  for (const text of ["toate cele 15 ediții","fără un număr minim","peste toate echipele absente","toate cele cinci întrebări","990 și 1.010","doar ele continuă","nu modifică totalurile","Jackpotul nu se împarte"]) await expect(rules).toContainText(text);
  await expect(page.locator("#prizes")).toContainText("1.000 LEI");
  await expect(page.locator("#prizes")).toContainText("Dintre echipele prezente la ultima ediție");
  const weekly = page.locator("details").filter({hasText:"Punctaj și departajare"});
  await weekly.locator("summary").click();
  await expect(weekly).toContainText("printr-o întrebare de estimare numerică");
  await expect(weekly).toContainText("doar ele continuă cu câte o întrebare suplimentară");
  await expect(weekly).toContainText("Punctajele ediției rămân neschimbate.");
  await expect(weekly).not.toContainText("Duelul");
});

test("verified team shares the current score with Echipa mea, explicit filters survive reload and unlinked names stay neutral",async ({page})=>{
  const team = await (await page.request.post("/__test/team",{data:{name:longName}})).json();
  const data = fixture(team.id);
  await page.route("**/api/leaderboard",route=>route.fulfill({json:data}));
  await page.goto("/#leaderboard");
  const board = page.locator("#leaderboard");
  const mine = board.getByRole("row").filter({hasText:"Echipa ta"});
  const season = board.locator("#leaderboard-season");
  const edition = board.locator("#leaderboard-edition");
  await expect(mine.locator("td").last()).toHaveText("56,25");
  await edition.selectOption("1");
  const originalViewport = page.viewportSize()!;
  for (const width of [320,390,430,1440]) {
    await page.setViewportSize({width,height:850});
    await expect(board.getByRole("columnheader")).toHaveText(["Loc","Echipă","Punctaj"]);
    await expect(edition.locator("option:checked")).toHaveText(/Ediția 1 · 6 oct.*2026/);
    await expect(board.getByText(/Ultima ediție publicată/)).toHaveCount(0);
    await expect(mine.locator("td")).toHaveText(["1","56,25"]);
    await expect(mine.getByRole("rowheader")).toContainText("Echipa ta");
    expect(await board.getByRole("region").evaluate(el=>el.scrollWidth <= el.clientWidth+1)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  }
  await page.setViewportSize(originalViewport);
  await edition.selectOption("9");
  await page.reload();
  await expect(edition).toHaveValue("9");
  await expect(mine.locator("td").last()).toHaveText("0");
  await season.selectOption("2026-s2");
  await expect(edition).toHaveValue("all");
  await expect(mine.locator("td").last()).toHaveText("95");
  await season.selectOption("all");
  await page.reload();
  await expect(season).toHaveValue("all");
  await expect(mine.locator("td").last()).toHaveText("151,25");
  await expect(board.getByRole("columnheader").last()).toHaveText("Total");
  await expect(board.getByRole("columnheader")).toHaveCount(5);
  await page.goto("/echipa");
  await expect(page.locator("#team")).toContainText("56,25 Puncte");
  data.rows[0].teamId = null;
  await page.goto("/#leaderboard");
  await expect(board.getByRole("row").filter({hasText:longName})).toBeVisible();
  await expect(mine).toHaveCount(0);
  data.rows[0].teamId = data.rows[1].teamId = team.id;
  await page.reload();
  await expect(board.locator("tbody tr")).toHaveCount(3);
  await expect(mine).toHaveCount(0);
  data.currentSeasonId = "2026-s2";
  data.seasons[0].editions = [];
  data.seasons[0].updatedAt = null;
  await page.reload();
  await expect(season).toHaveValue("2026-s2");
  await expect(board).toContainText("Nu există încă rezultate publicate pentru acest sezon.");
  await expect(board.locator("table")).toHaveCount(0);
  await expect(board).not.toContainText("Actualizat");
  await season.selectOption("2026-s1");
  await expect(board.locator("tbody tr")).toHaveCount(3);
});


test("admin can preview, cancel and undo a rename between unregistered Excel names",async ({page,isMobile})=>{
  const {default:ExcelJS}=await import("exceljs");
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet("Overall Ranking");
  const old="Cazanul Iadăra", current="Cazanul Nou";
  sheet.addRow(["Numele echipei","Ediția 1","Ediția 2","Scor Final"]);
  sheet.addRow([old,12.25,null,12.25]);
  sheet.addRow([current,null,3,3]);
  sheet.addRow(["Rival",5,0,5]);
  const headers={"x-admin-password":"browser-test-admin","x-forwarded-for":isMobile?"192.0.2.175":"192.0.2.174"};
  const upload=await page.request.post("/api/admin/leaderboard/import?year=2026&season=1",{headers:{...headers,"content-type":"application/octet-stream"},data:Buffer.from(await workbook.xlsx.writeBuffer())});
  expect(upload.ok()).toBe(true);
  const admin = await (await page.request.get("/api/admin/leaderboard",{headers})).json();
  const alias = (name:string) => "alias:"+admin.identities.find((item:{name:string})=>item.name===name).id;
  const results = async () => (await (await page.request.get("/api/leaderboard")).json()).rows.map((row:{name:string,total:number})=>[row.name,row.total]);
  await page.goto("/admin");
  await page.getByLabel("Parolă de Administrator").fill("browser-test-admin");
  await page.getByRole("button",{name:"Autentifică-te",exact:true}).click();
  await page.getByRole("button",{name:"Clasament",exact:true}).click();
  const edit = page.getByRole("button",{name:"Modifică asocierea pentru "+old});
  const select = page.getByLabel(old,{exact:true});
  const confirm = page.getByRole("button",{name:"Confirmă asocierea"});
  await edit.click();
  await select.selectOption(alias("Rival"));
  await expect(page.getByRole("alert")).toContainText("ediția 1");
  await expect(confirm).toHaveCount(0);
  await select.selectOption(alias(current));
  await expect(page.getByText("Rezultate afectate · 2")).toBeVisible();
  await page.getByRole("button",{name:"Anulează",exact:true}).click();
  expect(await results()).toContainEqual([old,1225]);
  await edit.click();
  await select.selectOption(alias(current));
  await confirm.click();
  await expect(edit).toContainText(current);
  expect(await results()).toContainEqual([current,1525]);
  await edit.click();
  await select.selectOption("");
  await confirm.click();
  await expect(edit).toContainText("Fără asociere");
  expect(await results()).toContainEqual([old,1225]);
  expect(await results()).toContainEqual([current,300]);
});
