import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import express from "express";
import { createServer } from "node:http";
import ExcelJS from "exceljs";
import { zipSync } from "fflate";
import { leaderboardStandings, leaderboardNameKey } from "../shared/leaderboard.js";
import { TeamService } from './team-service.js';
import { calendar } from './calendar.js';
import { leaderboardSeason, latestStarted, readAliases, reviewLeaderboardLink, parseLeaderboard, planLeaderboardImport, publicLeaderboard, validateLinks } from "./leaderboard.js";
import { MemStorage, storage } from "./storage.js";
import { hashPassword, setupSecurity } from "./security.js";
import { registerRoutes } from "./routes.js";

async function workbook(headers: string[], rows: unknown[][]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Overall Ranking");
  sheet.addRow(headers);
  rows.forEach(row => sheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
async function publish(source: MemStorage, buffer: Buffer, year = 2026, number = 1, now = new Date("2027-12-31T12:00:00Z")) {
  const parsed = await parseLeaderboard(buffer);
  return source.withTeamMutation(async source => {
    const plan = await planLeaderboardImport(source, parsed, year, number, now);
    for (const identity of plan.changed) await source.saveLeaderboardIdentity(identity);
    await source.saveLeaderboardSeason(plan.season);
    return plan;
  });
}
async function view(source: MemStorage) {
  return publicLeaderboard(await source.getLeaderboardIdentities(), await source.getLeaderboardSeasons(), await source.getAllTeams(), new Date("2027-12-31T12:00:00Z"), undefined, await readAliases(source));
}

test("long seasons support edition numbers and workbooks beyond 100 columns", async () => {
  const headers = Array.from({ length: 105 }, (_, index) => "Edition " + (index + 1));
  const result = await parseLeaderboard(await workbook(["Team", ...headers, "Total"], [["Owls", ...headers.map(() => 1), 105]]));
  assert.equal(result.editions.length, 105);
  assert.equal(result.rows[0].scores[105], 100);
});

test("the supplied Excel workbook imports all seven teams and preserves quarter points", async () => {
  const data = await parseLeaderboard(await readFile(new URL("../tests/fixtures/leaderboard-example.xlsx", import.meta.url)));
  assert.deepEqual(data.editions, [1]);
  assert.equal(data.rows.length, 7);
  assert.equal(data.rows[0].name, "Ciorbă cu Crutoane");
  assert.equal(data.rows[0].scores[1], 6425);
  assert.equal(data.totalWarnings, 0);
});

test("blank columns are unpublished, zero is a participation, formulas and decimal commas work, totals are recomputed", async () => {
  const data = await parseLeaderboard(await workbook(["Team name", "Edition 1", "Edition 2", "Edition 3", "Overall score"], [
    ["One Team", "64,25", { formula: "1+1", result: 2 }, null, { formula: "SUM(B2:C2)", result: 66.25 }],
    ["Zero Team", 0, "—", null, 99],
    ["Absent Team", null, "-", null, 0],
  ]));
  assert.deepEqual(data.editions, [1, 2]);
  assert.deepEqual(data.rows[0].scores, { 1: 6425, 2: 200 });
  assert.deepEqual(data.rows[1].scores, { 1: 0 });
  assert.deepEqual(data.rows[2].scores, {});
  assert.equal(data.totalWarnings, 1);
});

test("malformed, oversized and ambiguous workbooks and invalid scores are rejected", async () => {
  await assert.rejects(parseLeaderboard(Buffer.from("not excel")), /Excel invalid/);
  await assert.rejects(parseLeaderboard(Buffer.alloc(2 * 1024 * 1024 + 1)), /maximum 2 MB/);
  await assert.rejects(parseLeaderboard(Buffer.from(zipSync({ "large.xml": new Uint8Array(13 * 1024 * 1024) }))), /prea complex/);
  for (const value of [-1, 1.234, "NaN", "=WEBSERVICE(\"x\")", { formula: "1+1" }, { error: "#VALUE!" }]) {
    await assert.rejects(parseLeaderboard(await workbook(["Numele echipei", "Ediția 1", "Scor Final"], [["Team", value, 0]])));
  }
  await assert.rejects(parseLeaderboard(await workbook(["Team name", "Edition 1", "Total"], [[" Team   Name ", 1, 1], ["team name", 2, 2]])), /nume de echipe duplicate/);
  await assert.rejects(parseLeaderboard(await workbook(["Team name", "Edition 1", "Edition 1", "Total"], [["Team", 1, 2, 3]])), /coloane duplicate/);
});

test("reuploads replace edition results without duplicating totals, partial files preserve history and other seasons", async () => {
  const source = new MemStorage();
  const columns = ["Team name", "Edition 1", "Edition 2", "Total"];
  await publish(source, await workbook(columns, [["First Team", 10.25, 20, 30.25], ["Second Team", 20, null, 20]]));
  await publish(source, await workbook(["Team name", "Edition 2", "Total"], [["First Team", 25, 25], ["Third Team", 0, 0]]));
  let result = await view(source);
  assert.equal(result.rows.find(row => row.name === "First Team")!.total, 3525);
  assert.equal(result.rows.find(row => row.name === "Second Team")!.total, 2000);
  assert.equal(result.rows.find(row => row.name === "Third Team")!.total, 0);
  const file = await workbook(["Team name", "Edition 1", "Total"], [["First Team", 5.75, 5.75]]);
  await publish(source, file, 2026, 2);
  await publish(source, file, 2026, 2);
  await publish(source, file, 2027, 1);
  result = await view(source);
  assert.equal(result.seasons.length, 3);
  assert.equal(result.rows.find(row => row.name === "First Team")!.total, 4675);
  assert.deepEqual(result.seasons.map(item => item.id), ["2027-s1", "2026-s2", "2026-s1"]);
  assert.equal((await source.getLeaderboardIdentities()).length, 3);
});

test("future results cannot be published, and future stored results are excluded from public totals", async () => {
  const source = new MemStorage();
  const file = await workbook(["Team name", "Edition 1", "Edition 2", "Total"], [["Team", 10, 20, 30]]);
  await assert.rejects(publish(source, file, 2026, 1, new Date("2026-10-12T12:00:00Z")), /deja loc/);
  assert.equal((await source.getLeaderboardSeasons()).length, 0);
  assert.equal((await source.getLeaderboardIdentities()).length, 0);
  await publish(source, file);
  const result = publicLeaderboard(await source.getLeaderboardIdentities(), await source.getLeaderboardSeasons(), [], new Date("2026-10-12T12:00:00Z"));
  assert.deepEqual(result.seasons[0].editions.map(item => item.number), [1]);
  assert.equal(result.rows[0].total, 1000);
});

test("exact name matches link automatically; aliases merge across seasons and deletion preserves results", async () => {
  const source = new MemStorage();
  const user = await source.createUser({ name: "Captain", email: "captain@example.test", role: "MEMBER" });
  const team = await source.createTeam({ name: "Ciorbă cu Crutoane", leaderId: user.id, inviteCode: "LB-123456" });
  const sample = await readFile(new URL("../tests/fixtures/leaderboard-example.xlsx", import.meta.url));
  assert.equal((await publish(source, sample)).autoLinked, 1);
  await publish(source, await workbook(["Team name", "Edition 1", "Total"], [["New Team Name", 10.25, 10.25]]), 2026, 2);
  const identities = await source.getLeaderboardIdentities();
  const alias = identities.find(item => item.name === "New Team Name")!;
  alias.teamId = team.id;
  validateLinks(identities, await source.getLeaderboardSeasons());
  await source.saveLeaderboardIdentity(alias);
  let result = await view(source);
  assert.equal(result.rows.filter(row => row.teamId === team.id).length, 1);
  assert.equal(result.rows.find(row => row.teamId === team.id)!.total, 7450);
  await publish(source, sample);
  assert.equal((await view(source)).rows.find(row => row.teamId === team.id)!.total, 7450);
  await source.deleteTeam(team.id);
  result = await view(source);
  assert.equal(result.rows.find(row => row.name === "Ciorbă cu Crutoane")!.total, 6425);
  assert.equal(result.rows.every(row => row.teamId === null), true);
});

test("link conflicts cannot merge two competing teams from the same edition", async () => {
  const source = new MemStorage();
  await publish(source, await workbook(["Team name", "Edition 1", "Total"], [["First Team", 10, 10], ["Second Team", 20, 20]]));
  const identities = await source.getLeaderboardIdentities();
  identities.forEach(identity => { identity.teamId = "same-team"; });
  const seasons = await source.getLeaderboardSeasons();
  assert.throws(() => validateLinks(identities, seasons), /alt rând din aceeași ediție/);
});

test("admin API previews without mutation, protects writes, preserves manual links, rejects future imports, and omits private team data", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-14T12:00:00Z") });
  const password = "leaderboard-admin-test";
  await storage.setAdminPasswordHash(await hashPassword(password));
  const user = await storage.createUser({ name: "Private Captain", email: "private@example.test", role: "MEMBER" });
  const team = await storage.createTeam({ name: "Registered Team", leaderId: user.id, inviteCode: "PRIVATE-LB" });
  const app = express(); setupSecurity(app); app.use(express.json());
  const server = createServer(app); await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const headers = { "x-admin-password": password };
  const file = await workbook(["Team name", "Edition 1", "Total"], [["Workbook Team", 42.25, 42.25]]);
  const path = "/api/admin/leaderboard/import?year=2026&season=1";
  const upload = (suffix = "", authenticated = true, body = file) => fetch(base + path + suffix, { method: "POST", headers: { "content-type": "application/octet-stream", ...(authenticated ? headers : {}) }, body });
  assert.equal((await upload("", false)).status, 401);
  assert.equal((await fetch(base + "/api/admin/leaderboard")).status, 401);
  assert.equal((await upload("&preview=1")).status, 200);
  assert.equal((await storage.getLeaderboardIdentities()).length, 0);
  assert.equal((await upload()).status, 200);
  const identities = await storage.getLeaderboardIdentities();
  const identity = identities.find(item => item.nameKey === leaderboardNameKey("Workbook Team"))!;
  const link = async (teamId: string | null) => {
    const change = (preview: boolean, token?: string) => fetch(base + `/api/admin/leaderboard/teams/${identity.id}` + (preview ? "?preview=1" : ""), {
      method: "PATCH", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ teamId, token }),
    });
    const check = await change(true);
    if (!check.ok) return check;
    const review = await check.json();
    assert.equal(review.records[0].score, 4225);
    assert.equal((await change(false)).status, 400);
    return change(false, review.token);
  };
  assert.equal((await link("nonexistent")).status, 400);
  assert.equal((await link(team.id)).status, 200);
  assert.equal((await upload()).status, 200);
  assert.equal((await storage.getLeaderboardIdentities()).find(item => item.id === identity.id)!.teamId, team.id);
  const response = await fetch(base + "/api/leaderboard");
  assert.equal(response.headers.get("cache-control"), "no-store");
  const result = await response.json();
  assert.equal(result.rows[0].name, team.name);
  assert.equal(result.rows[0].total, 4225);
  assert.equal(JSON.stringify(result).includes(user.email), false);
  assert.equal(JSON.stringify(result).includes(team.inviteCode), false);
  assert.equal((await upload("", true, await workbook(["Team name", "Edition 3", "Total"], [["Future Team", 10, 10]]))).status, 400);
  assert.equal((await storage.getLeaderboardIdentities()).length, 1);
  assert.equal((await link(null)).status, 200);
  assert.equal((await upload()).status, 200);
  assert.equal((await storage.getLeaderboardIdentities())[0].teamId, null, "An explicit unlink survives future imports");
});

test("standings use the latest opening in Bucharest across holidays, the January gap and the summer rollover", async () => {
  const source = new MemStorage();
  const at = (date: string) => leaderboardSeason(source, new Date(date));
  for (const date of ["2026-12-26", "2027-01-02", "2027-01-31", "2027-02-02T17:59:59Z"]) {
    const current = await at(date);
    assert.deepEqual([current?.startYear, current?.number], [2026,1]);
  }
  for (const date of ["2027-02-02T18:00:00Z", "2027-08-31"]) {
    const current = await at(date);
    assert.deepEqual([current?.startYear, current?.number], [2026,2]);
  }
  const now = new Date("2026-12-27T18:00:00Z");
  const saved = await calendar(source, now);
  saved.seasons.push({ number:3, startYear:2026, name:"Configurat devreme" });
  saved.editions.push({ ...saved.editions[0], seasonNumber:3, instant:"2027-09-01T17:00:00Z" });
  assert.equal(latestStarted(saved, now)?.number,1);
  saved.editions.at(-1)!.instant = "2026-12-26T17:00:00Z";
  assert.equal(latestStarted(saved, now)?.number,3);
  saved.editions.at(-1)!.cancelled = true;
  assert.equal(latestStarted(saved, now)?.number,1);
});

test("15 editions all count, empty seasons stay empty, totals and ranks isolate seasons", async () => {
  const source = new MemStorage();
  const scores = Array.from({length:15}, (_,i) => i+1);
  await publish(source, await workbook(["Team", ...scores.map(n => "Edition " + n), "Total"], [
    ["Full", ...scores, 120], ["Once",120], ["Zero",0], ["Absent",null],
  ]));
  const now = new Date("2027-02-03");
  const empty = publicLeaderboard(await source.getLeaderboardIdentities(),await source.getLeaderboardSeasons(),[],now,await leaderboardSeason(source,now));
  assert.equal(empty.currentSeasonId,"2026-s2");
  assert.equal(empty.seasons[0].updatedAt,null);
  assert.deepEqual(leaderboardStandings(empty,empty.currentSeasonId!),[]);
  await publish(source,await workbook(["Team","Edition 1","Total"],[["Full",90,90],["Other",50,50]]),2026,2);
  const data = await view(source);
  const season = leaderboardStandings(data,"2026-s1");
  assert.deepEqual(season.map(row=>[row.name,row.rank,row.visibleTotal]),[["Full",1,12000],["Once",1,12000],["Zero",3,0]]);
  assert.equal(leaderboardStandings(data,"2026-s1",15)[0].visibleTotal,1500);
  assert.equal(leaderboardStandings(data,"all")[0].visibleTotal,21000);
});

test("only unique normalized names match, digits and spelling survive and leadership never controls scores", async () => {
  const source = new MemStorage();
  const member = (name:string) => source.createUser({name,email:name+"@example.test", role:"MEMBER"});
  const captain = await member("Captain"), next = await member("Next");
  const team = await source.createTeam({name:"Cazanul Iadăra",leaderId:captain.id,inviteCode:"TRIVIA"});
  await source.updateUserTeam(next.id, team.id);
  for (const [i,name] of ["Hingherii","Hingherii 2","Test Team","Test   Team"].entries()) {
    await source.createTeam({name,leaderId:(await member("user"+i)).id,inviteCode:"code"+i});
  }
  const spelling = "CAZANUL   IADA\u0306RA";
  const file = await workbook(["Team","Edition 1","Total"],[[spelling,12,12],["Hingherii",1,1],["Hingherii 2",2,2],["TEST TEAM",10,10],["Captain",3,3]]);
  assert.equal((await publish(source,file)).autoLinked,3);
  assert.ok((await source.getLeaderboardIdentities()).some(i=>i.name === spelling));
  await new TeamService(source).transfer(captain.id,team.id,next.id);
  await publish(source,file);
  const {rows} = await view(source);
  assert.equal(rows.find(row=>row.teamId===team.id)?.total,1200);
  assert.deepEqual(rows.filter(row=>row.name.startsWith("Hingherii")).map(row=>row.total).sort(),[100,200]);
  assert.ok(rows.filter(row=>["TEST TEAM","Captain"].includes(row.name)).every(row=>row.teamId===null));
});

test("rename reviews cover both records, reject stale confirmations and collisions, and can be reversed without altering Excel rows", async () => {
  const source = new MemStorage();
  const headers = ["Team","Edition 1","Edition 2","Total"];
  const file = await workbook(headers,[["Cazanul Iadăra",10,null,10],["Cazanul Nou",null,0,0],["Other",1,2,3]]);
  await publish(source,file);
  const [old, current, other] = await source.getLeaderboardIdentities();
  const review = (alias:string|null,token?:string) => source.withTeamMutation(db => reviewLeaderboardLink(db,old.id,null,alias,token));
  const plan = await review(current.id);
  assert.deepEqual(plan.records.map(row=>row.score),[1000,0]);
  assert.equal((await view(source)).rows.length,3);
  await assert.rejects(review(other.id), /ediția 1/);
  await publish(source,await workbook(["Team","Edition 1","Total"],[[old.name,12,12]]));
  await assert.rejects(review(current.id,plan.token), /s-au schimbat/);
  await publish(source,file);
  const original = await source.getLeaderboardSeasons();
  await review(current.id,(await review(current.id)).token);
  assert.deepEqual(await source.getLeaderboardSeasons(),original);
  await publish(source,file);
  await publish(source,file);
  const before = await view(source);
  assert.equal(before.rows.length,2);
  assert.deepEqual(before.rows.find(row=>row.name===current.name)?.scores,{"2026-s1:e1":1000,"2026-s1:e2":0});
  await assert.rejects(publish(source,await workbook(headers,[[old.name,10,null,10],[current.name,0,null,0]])),/ediția 1/);
  assert.deepEqual(await view(source),before);
  await review(null,(await review(null)).token);
  assert.equal((await view(source)).rows.length,3);
  assert.deepEqual(await source.getLeaderboardIdentities(),[old,current,other]);
});

test("Season I through edition 11, identical upload, absent versus zero, linked team total", async () => {
  const source = new MemStorage();
  const captain = await source.createUser({ name:"Captain", email:"leader@example.test", role:"MEMBER" });
  const teammate = await source.createUser({ name:"Teammate", email:"member@example.test", role:"MEMBER" });
  const team = await source.createTeam({name:"Synthetic Eleven", leaderId:captain.id, inviteCode:"ELEVEN"});
  await source.updateUserTeam(teammate.id, team.id);
  const headers = Array.from({length:11}, (_,i) => "Edition " + (i+1));
  const file = await workbook(["Team", ...headers, "Total"], [
    [team.name, 1,2,3,4,5,6,7,8,9,10,11,66],
    ["Zero", ...Array(9).fill(null),0,null,0],
    ["Absent", ...Array(10).fill(null),11,11],
  ]);
  const now = new Date("2026-12-28T10:00:00+02:00");
  for (let i=0;i<2;i++) {
    await publish(source,file,2026,1,now);
    const board = await view(source);
    assert.equal(board.seasons[0].editions.length,11);
    assert.equal(board.rows.length,3);
    const mine = board.rows.filter(row => row.teamId === team.id);
    assert.equal(mine.length,1);
    assert.equal(mine[0].total,6600);
    assert.equal(mine[0].scores["2026-s1:e1"],100);
    assert.equal(mine[0].scores["2026-s1:e11"],1100);
    assert.deepEqual(leaderboardStandings(board,"2026-s1",10).map(r=>r.visibleTotal),[1000,0]);
    assert.deepEqual(leaderboardStandings(board,"2026-s1",11).map(r=>r.visibleTotal),[1100,1100]);
  }
});
