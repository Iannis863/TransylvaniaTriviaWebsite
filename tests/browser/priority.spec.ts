import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";

test.use({extraHTTPHeaders:{"x-forwarded-for":"192.0.2.209"}});
for (const captain of [false,true]) for (const waiting of [false,true]) {
  test("weekly UI to private receipt · "+(captain?"captain":"guest")+(waiting?" waiting":" confirmed"),async({page,browser,isMobile,baseURL})=>{
    const name="Flow-"+randomUUID();
    const data={name};
    const partner = await browser.newContext({baseURL});
    const messages = async () => (await (await page.request.post("/__test/mail",{data})).json()) as {text:string;html:string}[];
    await page.request.post("/__test/capacity",{data:{full:waiting}});
    try {
      if (captain) {
        const team=await (await page.request.post("/__test/team",{data})).json();
        await partner.request.post("/__test/team",{data:{withoutTeam:true}});
        expect((await partner.request.post("/api/teams/join",{data:{inviteCode:team.inviteCode}})).ok()).toBe(true);
      }
      if(isMobile) await page.setViewportSize({width:375,height:667});
      await page.goto("/?src=tiktok");
      await page.locator("#hero .gold-btn").click();
      const form = page.locator("#registration form");
      if (!captain) {
        await expect(form.getByLabel("Nume Echipă *")).toHaveAttribute("autocomplete","organization");
        await expect(form.getByLabel("Nume Căpitan *")).toHaveAttribute("autocomplete","name");
        await expect(form.getByLabel("Adresă Email")).toHaveAttribute("autocomplete","email");
        await form.getByLabel("Nume Echipă *").fill(name);
        await form.getByLabel("Nume Căpitan *").fill("Test");
        await form.getByLabel("Adresă Email").fill(name+"@example.test");
      } else {
        await expect(form.getByLabel("Nume Echipă *")).toHaveValue(name);
        await page.getByLabel("Câți jucători participă la această ediție?").selectOption("3");
      }
      const response=page.waitForResponse(r=>r.url().endsWith("/api/registrations") && r.request().method()==="POST");
      if (captain) await page.locator("#registration").getByRole("button",{name:waiting?"INTRĂ PE LISTA DE AȘTEPTARE":"1-CLICK ÎNSCRIERE ECHIPĂ",exact:true}).first().click();
      else await form.locator("button[type=submit]").click();
      const booking=await (await response).json();
      if (captain) expect(booking.memberCount).toBe(3);
      expect(booking.status).toBe(waiting?"WAITLISTED":"CONFIRMED");
      await expect(page.locator("#registration")).toContainText("Apropo, cum ai aflat de noi?");
      const copies=await messages();
      const n=captain?2:1;
      expect(copies).toHaveLength(n);
      const owners=copies.filter(p=>p.text.includes("/api/rezervare#"));
      expect(owners).toHaveLength(1);
      expect(owners[0].html).toContain(waiting?"Gestionează înscrierea":"Gestionează rezervarea");
      expect(copies.filter(p=>p.html.includes("/api/rezervare#"))).toHaveLength(1);
      const link=owners[0].text.match(/https:\/\/transilvaniatrivia\.ro(\/api\/rezervare#\S+)/)!;
      await page.goto(link[1]);
      await expect(page.locator("#team")).toHaveText(name);
      await page.locator("#count").selectOption("6");
      await page.locator("#save").click();
      await expect(page.locator("#msg")).toHaveText("Modificările au fost salvate.");
      const updated=await messages();
      expect(updated).toHaveLength(2*n);
      expect(updated.slice(n).every(p=>p.text.includes("→ 6") && p.text.includes("60 lei"))).toBeTruthy();
      await page.goto(link[1]);
      await expect(page.locator("#size")).toHaveText("6");
      await page.locator("#remove").click();
      await page.locator("#confirm").click();
      await expect(page.locator("#msg")).toHaveText(waiting?"Înscrierea a fost retrasă.":"Rezervarea a fost anulată.");
      const receipts=(await messages()).slice(2*n);
      expect(receipts).toHaveLength(n);
      expect(receipts.every(p=>!p.html.includes("rezervare#") && !p.text.includes("rezervare#"))).toBeTruthy();
    } finally {
      await partner.close();
      await page.request.post("/__test/capacity",{data:{full:false}});
    }
  });
}

test("same synthetic Excel through 11 in the captain and teammate views",async({page,browser,baseURL,isMobile})=>{
  const name = "Synthetic Eleven "+randomUUID().slice(0,8);
  const team=await (await page.request.post("/__test/team",{data:{name}})).json();
  const partner=await browser.newPage({baseURL});
  expect((await page.request.post("/__test/board",{data:{}})).ok()).toBeTruthy();
  try {
    await partner.request.post("/__test/team",{data:{withoutTeam:true}});
    expect((await partner.request.post("/api/teams/join",{data:{inviteCode:team.inviteCode}})).ok()).toBe(true);
    const book=new ExcelJS.Workbook();
    const sheet=book.addWorksheet("Overall Ranking");
    sheet.addRow(["Team",...Array.from({length:11},(_,i)=>"Edition "+(i+1)),"Total"]);
    sheet.addRow([name,1,2,3,4,5,6,7,8,9,10,11,66]);
    sheet.addRow(["Zero",...Array(9).fill(null),0,null,0]);
    const file=Buffer.from(await book.xlsx.writeBuffer());
    const headers={"x-admin-password":"browser-test-admin","content-type":"application/octet-stream"};
    for (let i=0;i<2;i++) {
      const upload=await page.request.post("/api/admin/leaderboard/import?year=2026&season=1",{headers,data:file});
      expect(upload.ok()).toBeTruthy();
    }
    for (const client of [page,partner]) {
      await client.goto("/#leaderboard");
      const board=client.locator("#leaderboard");
      await expect(board.locator("#leaderboard-season")).toHaveValue("2026-s1");
      const mine=board.getByRole("row").filter({hasText:"Echipa ta"});
      await expect(mine.locator("td").last()).toHaveText("66");
      if (isMobile && client===page) {
        await mine.getByRole("button").click();
        await expect(board.locator("dd").last()).toHaveText("11");
      }
      await board.locator("#leaderboard-edition").selectOption("11");
      await expect(mine.locator("td").last()).toHaveText("11");
      await client.goto("/echipa");
      await expect(client.locator("#team")).toContainText("66 Puncte");
    }
  } finally {
    await page.request.post("/__test/board",{data:{restore:true}});
    await partner.close();
  }
});
