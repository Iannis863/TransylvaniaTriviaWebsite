import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { initialLogos, artwork, logoUrl, type Asset } from "../shared/logos.js";
import { bucharestInputToISO } from "../shared/custom-events.js";
import { getFullSchedule } from "../shared/schedule.js";
import { MemStorage } from "./storage.js";
import { registerLogos, resolveLogo, seedLogos, validateLogos } from "./logos.js";

const instant = (day:string) => Date.parse(bucharestInputToISO(day+"T00:00"));
const fixtures = () => ({
  seasons:[{number:1,name:"I",startYear:2026}],
  editions:getFullSchedule(2026,new Date("2026-12-28T10:00Z")).filter(ed=>ed.seasonNumber===1)
});

test("approved artwork, inclusive and exclusive local midnights, DST and actual next change",async()=>{
  for (const id of Object.keys(artwork) as Asset[]) {
    const bytes=await readFile("client/public"+logoUrl(id).split("?")[0]);
    assert.equal(bytes.toString("ascii",8,12),"WEBP");
    if (id !== "festive") {
      assert.equal(bytes.toString("ascii",12,16), "VP8X");
      assert.ok(bytes[20] & 16, id + " has alpha");
      assert.equal(bytes.readUIntLE(24,3)+1, 1254);
      assert.equal(bytes.readUIntLE(27,3)+1, 1254);
    }
  }
  const fixture=fixtures();
  const resolve=(now:number)=>resolveLogo(initialLogos,fixture,"",now);
  const changes:[string,Asset][]=[
    ["2026-12-23","craciun"],["2027-01-02","Logo"],["2027-01-20","finala"],["2027-01-27","Logo"],
    ["2027-02-09","valentines"],["2027-02-15","Logo"],["2027-04-26","paste"],["2027-05-04","Logo"],
    ["2027-10-25","halloween"],["2027-11-01","Logo"],["2027-11-29","ziua-nationala"],["2027-12-02","Logo"],
    ["2027-12-15","craciun"],["2028-01-02","Logo"],["2028-02-09","valentines"],["2028-02-15","Logo"],
    ["2028-10-25","halloween"],["2028-11-01","Logo"],["2028-11-29","ziua-nationala"],["2028-12-02","Logo"],
    ["2028-12-15","craciun"],["2029-01-02","Logo"]
  ];
  let prior:Asset="Logo";
  for(const [key,id] of changes){
    const at=instant(key);
    const before=resolve(at-1);
    assert.equal(before.current.src,logoUrl(prior),key);
    assert.equal(before.next?.at,at,key);
    assert.equal(before.next?.src,logoUrl(id));
    for (const delta of [0,1]) assert.equal(resolve(at+delta).current.src,logoUrl(id));
    prior=id;
  }
  assert.equal(resolve(instant("2027-01-05")).current.src,logoUrl("Logo"));
  assert.equal(resolve(instant("2028-04-27")).current.src,logoUrl("Logo"));
  for (const offset of ["02","03"]) assert.equal(resolve(Date.parse("2027-10-31T03:30+"+offset+":00")).current.src,logoUrl("halloween"));
});

test("moved, unknown, cancelled, unpublished and linked finales, overlap priority and expiring override",()=>{
  const cal=fixtures(), settings=structuredClone(initialLogos);
  const final=cal.editions.at(-1)!;
  const status=(key:string)=>resolveLogo(settings,cal,"",instant(key));
  final.instant="2027-01-22T18:00Z";
  assert.equal(status("2027-01-19").next?.at,instant("2027-01-20"));
  final.instant="2027-02-11T18:00Z";
  const overlap=status("2027-02-10");
  assert.match(overlap.warnings.join(),/Suprapunere/);
  assert.equal(overlap.current.src,logoUrl("finala"));
  assert.equal(overlap.next?.src,logoUrl("valentines"));
  settings.override={asset:"Logo",until:"2027-02-10T12:30"};
  const at=Date.parse("2027-02-10T12:30+02:00");
  for (const delta of [-1,0,1]) {
    const r=resolveLogo(settings,cal,"",at+delta);
    assert.equal(r.current.src,logoUrl(delta<0?"Logo":"finala"));
    if(delta<0) assert.equal(r.next?.at,at);
  }
  settings.override=null;
  final.cancelled=true;
  assert.equal(status("2027-02-10").current.src,logoUrl("valentines"));
  final.cancelled=false;
  final.isPublished=false;
  assert.match(status("2027-02-10").warnings.join(),/așteptarea/);
  cal.editions.pop();
  assert.equal(status("2027-01-19").current.src,logoUrl("Logo"));
  settings.finale.editions["1"]=cal.editions.at(-1)!.id;
  assert.equal(status("2027-01-19").current.src,logoUrl("finala"));
  const custom=resolveLogo(settings,cal,"/api/website/images/fixture",instant("2027-02-10"));
  assert.match(custom.current.src,/fixture/);
  assert.ok(custom.warnings.length);
});

test("reject cross-year overlaps, unknown artwork, missing expiry, invalid local time and forged finale",()=>{
  const now=instant("2026-12-28");
  const check=(patch:object)=>validateLogos({...initialLogos,...patch},fixtures().editions,now);
  const w={...initialLogos.windows[0],start:"2031-01-01",end:"2031-01-04"};
  assert.throws(()=>check({windows:[...initialLogos.windows,w]}),/suprapun/);
  assert.doesNotThrow(()=>check({windows:[...initialLogos.windows,{...w,enabled:false}]}));
  assert.throws(()=>check({windows:[{...w,asset:"missing"}]}));
  assert.throws(()=>check({finale:{...initialLogos.finale,editions:{1:"missing"}}}));
  for(const until of ["","2026-12-28T00:00","2027-03-28T03:30"]) assert.throws(()=>check({override:{asset:"Logo",until}}));
});

test("admin authorization, preview isolation, save conflict, restart and disabled schedules", async t=>{
  const source=new MemStorage();
  await seedLogos(source);
  const app=express();
  app.use(express.json());
  registerLogos(app,(req,res,next)=>{ if(req.get("x-test")) next(); else res.sendStatus(401); },source);
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const base="http://127.0.0.1:"+(server.address() as {port:number}).port+"/api/admin/website/logos";
  const request=(body?:object,auth=true)=>fetch(base,{method:body?"POST":"GET",headers:{"content-type":"application/json",...(auth?{"x-test":"yes"}:{})},body:JSON.stringify(body)});
  assert.equal((await request(undefined,false)).status,401);
  assert.equal((await request({},false)).status,401);
  const settings=structuredClone(initialLogos);
  settings.windows[0].enabled=false;
  const preview=await request({settings,preview:"2027-02-11T12:00"});
  assert.equal((await preview.json()).current.src,logoUrl("Logo"));
  assert.deepEqual((await source.readHomeContent()).logos,initialLogos);
  assert.equal((await request({settings})).status,200);
  assert.equal((await request({settings})).status,400);
  await seedLogos(source);
  assert.equal((await (await request()).json()).settings.windows[0].enabled,false);
});

test("uncached public schedule follows persisted overrides, edition edits and cancellation without a restart", async t => {
  const { createServer } = await import("node:http");
  const { storage } = await import("./storage.js");
  const { registerRoutes } = await import("./routes.js");
  const { hashPassword, setupSecurity } = await import("./security.js");
  assert.ok(storage instanceof MemStorage);
  t.mock.timers.enable({ apis:["Date"], now:instant("2027-01-02") });
  const app = express();
  setupSecurity(app);
  app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  const admin = "fixture-only-calendar";
  await storage.setAdminPasswordHash(await hashPassword(admin));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = "http://127.0.0.1:" + (server.address() as {port:number}).port + "/api";
  async function current() {
    const response = await fetch(base + "/schedule/current");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    return response.json();
  }
  async function change(path:string, data:object) {
    const response = await fetch(base + "/admin/" + path, {
      method:"POST", headers:{"content-type":"application/json","x-admin-password":admin},
      body:JSON.stringify(data)
    });
    assert.equal(response.status, 200, await response.text());
  }
  const first = await current();
  assert.equal(first.website.logo, logoUrl("Logo"));
  assert.equal(first.currentEdition.id, "s1-e12");
  assert.equal(first.eventDate, "2027-01-05T18:00:00.000Z");
  assert.equal(first.website.venue.name, "CinCin");
  assert.equal(first.logoRefresh, instant("2027-01-20") - Date.now());
  await change("website/logos", {settings:{...initialLogos,override:{asset:"halloween",until:"2027-01-05T00:00"}}});
  assert.equal((await current()).website.logo, logoUrl("halloween"));
  t.mock.timers.setTime(instant("2027-01-05"));
  assert.equal((await current()).website.logo, logoUrl("Logo"));
  t.mock.timers.setTime(instant("2027-01-20"));
  assert.equal((await current()).website.logo, logoUrl("finala"));
  await change("seasons", {action:"date", id:"s1-e15", date:"2027-01-28T20:00"});
  assert.equal((await current()).website.logo, logoUrl("Logo"));
  t.mock.timers.setTime(instant("2027-01-22"));
  assert.equal((await current()).website.logo, logoUrl("finala"));
  await change("editions/s1-e15/cancel", {confirm:"s1-e15"});
  assert.equal((await current()).website.logo, logoUrl("Logo"));
  for (const [day, expected] of [["2027-05-19","finala"],["2027-05-26","Logo"]] as const) {
    for (const delta of [-1,0,1]) {
      t.mock.timers.setTime(instant(day)+delta);
      const artwork = delta >= 0 ? expected : expected === "Logo" ? "finala" : "Logo";
      assert.equal((await current()).website.logo, logoUrl(artwork));
    }
  }
});

test("the 2026 transition upgrades an existing seed without altering disabled periods, uploads or explicit choices", async () => {
  const store = new MemStorage();
  const prior = structuredClone(initialLogos);
  prior.revision = 8;
  prior.windows[0].enabled = false;
  await store.writeContent("logos", prior);
  await seedLogos(store);
  const saved = (await store.readHomeContent()).logos!;
  assert.deepEqual(saved, prior);
  const dec = instant("2026-12-28");
  const select = (time: number, base = "") => resolveLogo(saved, fixtures(), base, time).current.src;
  assert.equal(select(dec), logoUrl("craciun"));
  assert.equal(select(instant("2027-01-02")), logoUrl("Logo"));
  assert.equal(select(instant("2027-01-05")), logoUrl("Logo"));
  assert.equal(select(instant("2027-02-10")), logoUrl("Logo"));
  const custom = "/api/website/images/fixture";
  assert.equal(select(dec, custom), custom);
  saved.override = { asset: "festive", until: "2026-12-29T00:00" };
  assert.equal(select(dec), logoUrl("festive"));
  assert.equal(select(instant("2026-12-29")), logoUrl("craciun"));
  saved.transition = false;
  assert.equal(select(instant("2026-12-29")), logoUrl("Logo"));
});
