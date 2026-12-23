import type { Express } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { formatEventDate } from "../shared/event-time.js";
import { teamSize } from "../shared/booking.js";
import { rateLimit } from "./security.js";
import { authorizeBooking } from "./booking-access.js";
import { cutoff } from "./booking-mail.js";
import { editBooking, releaseTable } from "./booking.js";
import { feeLine } from "./email.js";
import { storage } from "./storage.js";
import { notifications } from "./notifications.js";

const version = z.number().int().positive();
const mutation = z.discriminatedUnion("action", [
  z.object({ version, action: z.literal("update"), memberCount: z.number().int().min(teamSize.min).max(teamSize.max) }).strict(),
  z.object({ version, action: z.literal("cancel"), confirm: z.literal(true) }).strict(),
  z.object({ version, action: z.literal("withdraw"), confirm: z.literal(true) }).strict(),
]);

type Access = NonNullable<Awaited<ReturnType<typeof authorizeBooking>>>;
function view({ r, date, venue, event }: Access) {
  const end = cutoff(date);
  return {
    version: r.bookingVersion, team: r.teamName, count: r.memberCount, waiting: r.status === "WAITLISTED",
    date: formatEventDate(date, "ro"), venue: venue.name + " · " + venue.address, fee: feeLine(r.memberCount, event?.feeLabel),
    untilCutoff: +end - Date.now(), cutoff: formatEventDate(end, "ro"), closed: Date.now() >= +end, early: +end === +date
  };
}

export function registerReservation(app: Express) {
  app.use("/api/rezervare", rateLimit(100), (_req, res, next) => {
    res.set({ "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "DENY" });
    next();
  });
  app.get("/api/rezervare", (_req, res) => {
    const nonce = randomBytes(20).toString("base64");
    res.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
    res.type("html").send(screen(nonce));
  });
  app.get("/api/rezervare/date", async (req, res) => {
    const result = await authorizeBooking(storage, req.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "", new Date());
    if (!result) return void res.sendStatus(404);
    res.json(view(result));
  });
  app.post("/api/rezervare/date", async (req, res) => {
    const input = mutation.safeParse(req.body);
    if (!req.is("application/json") || !input.success) return void res.sendStatus(400);
    const token = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
    const access = await authorizeBooking(storage, token, new Date());
    if (!access) return void res.sendStatus(404);
    try {
      const result = await storage.withTeamMutation(source => source.withEditionMutation(access.r.editionId, async tx => {
        const current = await authorizeBooking(tx, token, new Date());
        if (!current || current.r.bookingVersion !== input.data.version || Date.now() >= +cutoff(current.date)) throw new RangeError();
        const { r } = current;
        if (input.data.action === "update") {
          const updated = await editBooking(tx, r, { memberCount: input.data.memberCount });
          return view({ ...current, r: updated });
        }
        if ((input.data.action === "withdraw") !== (r.status === "WAITLISTED")) throw new RangeError();
        await releaseTable(tx, r);
        return { removed: true };
      }));
      await notifications.flush(access.r.editionId);
      res.json(result);
    } catch (error) { res.sendStatus(error instanceof RangeError ? 409 : 503); }
  });
}

// A separate first-party document avoids the public site's analytics and remote assets.
// The fragment is cleared before any request. The bearer is kept only in this page's closure.
function screen(nonce: string) {
  return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Rezervarea echipei · Transilvania Trivia</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(ellipse at top,#30114c,#10041d 65%);color:#faf5ff;font:16px/1.5 system-ui,sans-serif}
main{width:min(100%,520px);margin:auto;padding:clamp(16px,5vw,36px) 16px}header{font-weight:850;font-size:13px;letter-spacing:.16em;color:#ffc30b}
section,dialog{background:#1b092b;border:1px solid #55316c;padding:clamp(16px,4vw,28px);border-radius:24px;color:inherit;overflow-wrap:anywhere}
section{margin-top:20px}dialog{max-width:min(420px,92vw)}dialog::backdrop{background:#08020ecc}h1,h2{line-height:1.15;margin:12px 0;font-size:clamp(24px,6vw,32px)}
small,p,dt{color:#d9bce9}dt{font-size:13px}dd{margin:0 0 12px;font-weight:600}b{color:#ffc30b}
button,select{cursor:pointer;width:100%;margin:8px 0 0;padding:13px;border-radius:16px;font:inherit;font-weight:700;color:#180b24;background:#ffc30b;border:0}
select{background:#301445;color:white;border:1px solid #8354a1}button:disabled{opacity:.6}button:focus-visible,select:focus-visible{outline:3px solid white;outline-offset:3px}
.danger{color:#fda4af;background:transparent;border:1px solid #963a60}footer{margin-top:24px;padding-top:18px;border-top:1px solid #55316c}
#msg{color:#ffc30b}#msg:empty{margin:0}
</style></head><body><main><header>TRANSILVANIA TRIVIA</header>
<section><div id="booking" hidden><b id="status"></b><h1 id="team"></h1>
<dl><dt>Data și ora · România</dt><dd id="date"></dd><dt>Locație</dt><dd id="venue"></dd><dt>Jucători</dt><dd id="size"></dd>
<dt id="cost"></dt><dd id="fee"></dd><dt>Termen pentru modificări</dt><dd id="end"></dd></dl>
<div id="controls"><label for="count">Număr de jucători</label><select id="count"></select>
<p id="rule"></p><button id="save">Salvează modificările</button></div></div>
<p role="status" id="msg">Se verifică rezervarea…</p>
<footer hidden id="release">Nu mai puteți ajunge?<button class="danger" id="remove"></button></footer></section>
<dialog id="dialog" aria-labelledby="question"><h2 id="question"></h2>
<p>Dacă vă răzgândiți, va trebui să vă înscrieți din nou, în limita locurilor disponibile.</p>
<button autofocus id="keep"></button><button class="danger" id="confirm"></button></dialog></main>
<script nonce="${nonce}">
(()=>{
const token=location.hash.slice(1);
history.replaceState(null,"",location.pathname);
let data,busy=false,timer;
const el=id=>document.getElementById(id), text=(id,value)=>{el(id).textContent=value};
for(let i=1;i<=6;i++)el("count").add(new Option(String(i),String(i)));
function render(r){
 data=r;
 clearTimeout(timer);
 if(!r.closed && r.untilCutoff<2147483000) timer=setTimeout(()=>{
   el("controls").hidden=el("release").hidden=true;
   el("dialog").close();
   text("msg","Termenul pentru modificări a expirat.");
 },Math.max(r.untilCutoff,0));
 el("booking").hidden=false;
 text("status",r.waiting?"Pe lista de așteptare · fără masă rezervată":"Rezervare confirmată");
 text("team",r.team);text("date",r.date);text("venue",r.venue);text("size",r.count);
 text("cost",r.waiting?"Taxă dacă se confirmă locul":"Taxă de participare");text("fee",r.fee);
 text("end",r.cutoff);el("count").value=r.count;
 el("controls").hidden=el("release").hidden=r.closed;
 text("rule",r.early?"Poți modifica rezervarea până la începerea quizului.":"Poți modifica rezervarea până la ora 19:00 în ziua quizului.");
 text("remove",r.waiting?"Retrage înscrierea":"Anulează rezervarea");
 text("question",r.waiting?"Sigur vreți să retrageți înscrierea?":"Sigur vreți să anulați rezervarea?");
 text("keep",r.waiting?"Păstrează înscrierea":"Păstrează rezervarea");
 text("confirm",r.waiting?"Confirmă retragerea":"Confirmă anularea");
}
async function request(action){
 if(busy)return;
 busy=true;
 for(const id of ["save","confirm","remove","count"])el(id).disabled=true;
 try{
 const response=await fetch("/api/rezervare/date",{method:action?"POST":"GET",credentials:"omit",cache:"no-store",
 headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
 body:action?JSON.stringify({version:data.version,action,...(action==="update"?{memberCount:Number(el("count").value)}:{confirm:true})}):undefined});
 if(!response.ok){
 if(response.status===404||response.status===409){
 el("booking").hidden=el("release").hidden=true;
 text("msg",response.status===404?"Linkul nu mai este valabil. Verifică ultimul email primit.":"Rezervarea s-a schimbat sau termenul a expirat. Redeschide ultimul link primit.");
 return;
 }
 throw Error();
 }
 const result=await response.json();
 if(result.removed){
 clearTimeout(timer);
 el("booking").hidden=el("release").hidden=true;
 text("msg",data.waiting?"Înscrierea a fost retrasă.":"Rezervarea a fost anulată.");
 }else{render(result);text("msg",result.closed?"Termenul pentru modificări a expirat.":action?"Modificările au fost salvate.":"")}
 }catch{text("msg","Nu am putut verifica rezultatul. Redeschide linkul din email.")}
 finally{busy=false;for(const id of ["save","confirm","remove","count"])el(id).disabled=false}
}
el("save").onclick=()=>request("update");
el("remove").onclick=()=>{el("dialog").showModal();el("keep").focus()};
el("keep").onclick=()=>el("dialog").close();
el("confirm").onclick=()=>{el("dialog").close();request(data.waiting?"withdraw":"cancel")};
request();
})();
</script></body></html>`;
}
