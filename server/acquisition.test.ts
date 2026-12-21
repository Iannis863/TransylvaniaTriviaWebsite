import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { registerRoutes } from "./routes.js";
import { MemStorage, storage } from "./storage.js";
import { setupSecurity, hashPassword } from "./security.js";
import { publicWaitingList } from "./booking.js";
import { acquisitionName, isCompletedSource } from "./acquisition-identity.js";
import { confirmationContext } from "./acquisition.js";

const guest = { teamName: "Trivia  Team", captainName: "Ana Pop", email: "ana@example.test", memberCount: 4, editionId: "s1-e1" };

test("the public queue uses submission time, breaks ties stably and only reveals the team name and attendance", async () => {
  const local = new MemStorage();
  const booking = await local.createRegistration({ ...guest, status: "WAITLISTED" });
  const result = publicWaitingList([
    { ...booking, id: "b" }, { ...booking, status: "CONFIRMED" },
    { ...booking, id: "a", teamName: "First tie" }, { ...booking, teamName: "Oldest", registeredAt: new Date(0) },
  ]);
  assert.deepEqual(result, ["Oldest", "First tie", guest.teamName].map(teamName => ({ teamName, memberCount: 4 })));
});

test("only known answers count and marketing uses the exact normalized name", () => {
  for (const name of ["Hingherii","hingherii","HINGHERII","  Hingherii  "]) assert.equal(acquisitionName(name),"hingherii");
  assert.equal(acquisitionName("ȘOIMII   2"), acquisitionName("S\u0326oimii  2"));
  for (const name of ["Hingherii 2","Hingherii Junior","Hingherii Cluj","Hingherii!"]) assert.notEqual(acquisitionName(name),"hingherii");
  for (const value of ["", null, undefined, "unknown", "unanswered", "placeholder", "  "]) assert.equal(isCompletedSource(value), false);
  assert.equal(isCompletedSource("other"), true);
});

test("attribution lookup failure preserves the question and completed reservation", async () => {
  const local = new MemStorage();
  const booking = await local.createRegistrationWithinCapacity(guest, 10);
  local.getAcquisitions = async () => { throw new Error("offline"); };
  assert.equal((await confirmationContext(booking, local)).askSource, true);
  assert.equal((await local.getRegistration(booking.id))?.status, "CONFIRMED");
});

test("original answers survive device, account, season and attendance changes and require the matching receipt", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-09-28T10:00:00Z") });
  assert.ok(storage instanceof MemStorage);
  await storage.setAdminPasswordHash(await hashPassword("test-admin-password"));
  const app = express(); setupSecurity(app); app.use(express.json());
  const server = createServer(app); await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const admin = { "x-admin-password": "test-admin-password" };
  async function send(path: string, body?: unknown, headers: Record<string,string> = {}, method = body ? "POST" : "GET") {
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
  }
  async function book(overrides: object, cookie = "") {
    const result = await send("/api/registrations", { ...guest, ...overrides }, { cookie });
    assert.equal(result.status, 201);
    return result.data;
  }
  const answer = (r: {id:string; receipt:string}, data?: unknown) =>
    send("/api/registrations/" + r.id + "/confirmation", data, { "x-registration-receipt":r.receipt });
  const report = async (filter = "") => (await send("/api/admin/acquisition" + filter, undefined, admin)).data;
  const first = await book({});
  assert.equal(first.askSource, true);
  assert.equal((await send("/api/admin/acquisition")).status, 401);
  assert.equal((await send("/api/registrations/" + first.id + "/confirmation", {source:"team"})).status,403);
  assert.equal((await answer(first,{source:"Instagram"})).status,400);
  assert.equal((await answer(first,{source:"team", teamId:"other"})).status,400);
  const second = await book({ teamName: " trivia team ", captainName:"ANA POP", email:"ANA@example.test", editionId:"s1-e2" });
  assert.equal(second.askSource, true);
  assert.equal((await answer({...second, receipt:first.receipt}, {source:"other"})).status,403);
  await Promise.all([first,second,first].map(r => answer(r,{source:"instagram"})));
  await answer(first,{source:"google"});
  assert.equal((await book({editionId:"s2-e1"})).askSource, false);
  assert.equal((await report()).records.length,1);
  assert.equal((await report()).records[0].source,"instagram");
  assert.equal((await book({editionId:"s2-e2",email:"another@example.test"})).askSource,false);
  assert.equal((await book({editionId:"s2-e3",captainName:"Bob Pop"})).askSource,false);

  const captain = await send("/api/auth/register", { name:guest.captainName, email:guest.email, password:"sample-password" });
  const team = (await send("/api/teams", {name:guest.teamName}, {cookie:captain.cookie})).data;
  for (let i=0;i<5;i++) {
    const user = await storage.createUser({name:"Member " + i, email:i+"@example.test", role:"MEMBER"});
    await storage.updateUserTeam(user.id, team.id);
  }
  const linked = await book({editionId:"s1-e3",teamId:team.id,memberCount:4},captain.cookie);
  assert.equal(linked.askSource,false);
  assert.equal(linked.memberCount,4);
  assert.equal((await storage.getTeamMembers(team.id)).length,6);
  assert.equal((await storage.getAcquisitions())[0].normalizedName, "trivia team");
  await storage.updateTeam(team.id,{name:"New name"});
  const renamed = await book({editionId:"s2-e4",teamId:team.id,memberCount:2},captain.cookie);
  assert.equal(renamed.askSource,true);
  assert.equal((await answer(renamed, {source:"google"})).data.saved,true);
  assert.equal((await book({editionId:"s2-e6",teamName:"New name"})).askSource,false);
  assert.equal((await storage.getRegistration(linked.id))?.memberCount,4);

  const wait = await book({teamName:"Referrals"});
  assert.equal((await answer(wait,{source:"team"})).data.canRefer,true);
  const later = await book({teamName:"Referrals",editionId:"s2-e5"});
  assert.equal(later.askSource,false);
  assert.equal((await answer(later,{referrer:"Cannot attach later"})).status,409);
  for (const [teamName,referrer] of [["Team A","Veteranii"],["Team B"," veteranII "]]) {
    const row = await book({teamName,editionId:"s2-e5"});
    await answer(row,{source:"team"});
    await answer(row,{referrer});
    await answer(row,{referrer:"Replacement"});
  }
  const stats = await report();
  assert.equal(stats.total,5);
  assert.equal(stats.records.length,5);
  assert.deepEqual(stats.referrals,[{name:"Veteranii",count:2}]);
  assert.equal(stats.unnamedReferrals,1);
  assert.ok(!JSON.stringify(stats).includes("@example.test"));
  const filtered = await report("?edition=s2-e5");
  assert.equal(filtered.records.length,2);
  assert.equal(filtered.total,3);
  assert.equal((await report("?season="+encodeURIComponent(filtered.editions.find((e:{id:string})=>e.id==="s2-e5").season))).records.length,3);
  await t.test("YouTube and historical university responses count separately and other details stay private", async () => {
    const editionId = "s2-e10";
    const original = {
      registrationId: "historical", editionId, normalizedName: "campus", teamName: "Campus",
      source: "university" as const, referrer: null, sourceDetails: null, answeredAt: new Date("2026-09-10"),
    };
    await storage.addAcquisition(original);
    async function fixture(teamName: string, edition = editionId) {
      const row = await storage.createRegistration({ ...guest, teamName, editionId: edition });
      return { id: row.id, ...await confirmationContext(row) };
    }
    assert.equal((await fixture(" CAMPUS ", "s2-e11")).askSource, false);
    const video = await fixture("Movie fans");
    assert.equal((await answer(video, { source: "university" })).status, 400);
    assert.equal((await answer(video, { source: "youtube" })).data.saved, true);
    assert.equal((await answer(video, { sourceDetails: "Wrong source" })).status, 409);
    assert.equal((await fixture("MOVIE    FANS", "s2-e11")).askSource, false);

    const other = await fixture("Radio fans");
    assert.equal((await answer(other, { source: "other" })).data.canDescribe, true);
    assert.equal((await answer(other, { referrer: "Wrong field" })).status, 409);
    for (const sourceDetails of [" ", "invalid\u0000text", "a".repeat(201), 5]) {
      assert.equal((await answer(other, { sourceDetails })).status, 400);
    }
    const later = await fixture("RADIO fans", "s2-e11");
    assert.equal(later.askSource, false);
    assert.equal((await answer(later, { sourceDetails: "From another booking" })).status, 409);
    const text = "Podcast " + "ș".repeat(192);
    const results = await Promise.all([1, 2].map(() => answer(other, { sourceDetails: "  " + text + "  " })));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    assert.equal((await answer(other, { sourceDetails: "Cannot replace" })).status, 409);
    assert.equal((await answer(other, { source: "other" })).data.canDescribe, false);
    assert.deepEqual((await answer(other)).data, { status: "CONFIRMED" });
    assert.ok(!JSON.stringify((await send("/api/registrations/active?editionId=" + editionId)).data).includes(text));
    assert.equal((await send("/api/admin/acquisition?edition=" + editionId)).status, 401);

    const stats = await report("?edition=" + editionId);
    assert.equal(stats.total, 3);
    assert.deepEqual(stats.records.map((r: {source:string}) => r.source).sort(), ["other", "university", "youtube"]);
    assert.equal(stats.records.find((r: {source:string}) => r.source === "other").sourceDetails, text);
    assert.deepEqual(await storage.getAcquisitions("campus"), [original]);
    assert.deepEqual(stats.referrals, []);
  });
  const removed = await book({teamName:"Removed"});
  await storage.deleteRegistration(removed.id);
  assert.equal((await answer(removed)).data.status,"CANCELLED");
  assert.equal((await answer(removed,{source:"facebook"})).status,409);
  t.mock.timers.setTime(Date.now()+3600001);
  assert.equal((await answer(wait,{referrer:"Expired"})).status,403);
});
