import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import express from "express";
import { gameTypes, puzzleSchedule, getPuzzleWeekId } from "../shared/puzzle-week.js";
import { canReleaseMore, defaultRules, capacityPolicy } from "../shared/booking.js";
import { storage, MemStorage } from "./storage.js";
import { calendar, seasonYears, activeSchedule } from "./calendar.js";
import { registerRoutes } from "./routes.js";
import { setupSecurity, establishSession, hashPassword } from "./security.js";
import { NotificationService } from "./notifications.js";
import { getWeeklyGameData } from "../client/src/lib/weeklyGames.js";
import { solution } from "./game-fixtures.js";

const winter = new Date("2026-12-01T22:00:00Z");
test("Romanian midnights, replacement, breaks, rollover, explicit links and conflicts", async () => {
  const data = await calendar(new MemStorage(), winter);
  const schedule = puzzleSchedule(data.editions);
  for (const [date, id] of [
    ["2026-11-25","s1-e8"], ["2026-12-03","s1-e9"], ["2026-12-09","s1-e10"],
    ["2026-12-23",undefined], ["2026-12-30",undefined], ["2027-01-06","s1-e12"],
  ] as const) {
    const at = new Date(date+"T00:00:00+02:00");
    const previous = schedule.current(new Date(+at-1000));
    const next = schedule.current(at);
    assert.equal(previous.edition?.id,id);
    assert.equal(+previous.nextResetAt,+at);
    assert.equal(+next.startDate,+at);
    assert.equal(next.weekIndex,previous.weekIndex+1);
  }
  assert.equal(schedule.current(winter).weekIndex,12);
  assert.equal(schedule.current(new Date(+winter-1000)).weekIndex,12);
  assert.equal(getPuzzleWeekId(13),"week-2026-12-03");
  const january = schedule.week(17).edition!;
  const moved = { ...january, instant:"2027-01-06T21:00:00+02:00" };
  const changed = puzzleSchedule([moved]);
  assert.equal(changed.current(new Date("2027-01-06T21:59:59Z")).weekId, schedule.week(17).weekId);
  assert.equal(changed.current(new Date("2027-01-06T22:00Z")).weekIndex,18);
  assert.equal(changed.week(18).nextResetAt.toISOString(),"2027-01-12T22:00:00.000Z");
  const unusual = { ...moved, instant:"2027-01-04T20:00:00+02:00" };
  assert.equal(puzzleSchedule([unusual]).week(17).edition,null);
  assert.equal(puzzleSchedule([{...unusual, gameWeekIndex:17}]).week(17).edition?.id,january.id);
  assert.equal(puzzleSchedule([{...january, gameWeekIndex:16}]).week(16).conflict,true);
  const conflict = puzzleSchedule([january, {...moved,id:"second"}]).week(17);
  assert.equal(conflict.conflict,true);
  assert.equal(conflict.edition,null);
  for (const unavailable of [{cancelled:true}, {isPublished:false}, {gameWeekIndex:null}]) {
    const inactive = puzzleSchedule([{...moved,...unavailable}]).week(17);
    assert.equal(inactive.edition,null);
    assert.equal(+inactive.nextResetAt,+schedule.week(17).nextResetAt);
  }
  assert.equal(seasonYears(data,1),"2026–2027");
  assert.equal(seasonYears(data,2),"2027");
  assert.equal(seasonYears({...data,editions:[]},1),"2026");
  assert.equal(seasonYears({...data,editions:[{...january,instant:"2026-12-31T22:10:00Z"}]},1),"2027");
});

test("capacity text depends on a reachable further stage", () => {
  assert.ok(canReleaseMore(10,defaultRules));
  assert.ok(canReleaseMore(12,defaultRules));
  assert.ok(!canReleaseMore(15,defaultRules));
  assert.ok(!canReleaseMore(8,capacityPolicy(undefined,defaultRules,8)));
  assert.ok(!canReleaseMore(12,capacityPolicy({mode:"fixed",maxTeams:12})));
  assert.ok(canReleaseMore(7,{initial:5,second:7,secondAt:4,third:13,thirdAt:6}));
  assert.ok(!canReleaseMore(7,{initial:5,second:7,secondAt:4,third:13,thirdAt:8}));
});

test("a moved edition preserves progress and cancellation blocks queued mail and upcoming fallback", async t => {
  t.mock.timers.enable({apis:["Date"], now:winter});
  const source = new MemStorage();
  const data = await calendar(source,winter);
  const ed = data.editions.find(ed => ed.id === "s1-e9")!;
  data.editions = [ed];
  const captain = await source.createUser({name:"Ana",email:"a@example.test",role:"MEMBER"});
  const team = await source.createTeam({name:"Aster",leaderId:captain.id,inviteCode:"ASTER"});
  const weekId = getPuzzleWeekId(12);
  for (const gameType of gameTypes) await source.savePuzzleProgress({ teamId:team.id, editionId:weekId, gameType, isSolved:true });
  let sent = 0;
  const mail = new NotificationService(source,async () => { sent++; return { success:true }; },null);
  await source.writeContent("calendar",data);
  await mail.queueGamesCompleted(team.id,weekId,winter);
  assert.equal((await mail.listDeliveries()).length,1);
  ed.cancelled = true;
  await source.writeContent("calendar",data);
  await mail.deliver(undefined,winter);
  assert.equal(sent,0);
  assert.equal(await activeSchedule(source),null);
  ed.cancelled = false;
  await source.writeContent("calendar",data);
  await mail.queueGamesCompleted(team.id,weekId,winter);
  await mail.deliver(undefined,winter);
  assert.equal(sent,1);
  await mail.queueGamesCompleted(team.id,weekId,winter);
  await mail.deliver(undefined,new Date("2026-12-02T22:00Z"));
  assert.equal(sent,1);
  assert.equal((await source.getPuzzleProgress(team.id,weekId)).length,5);
});

test("isolated authenticated play, parallel team solves, replay, guest proofs and private weekly reports", async t => {
  t.mock.timers.enable({apis:["Date"], now:winter});
  const password = "games-fixture-admin";
  await storage.setAdminPasswordHash(await hashPassword(password));
  const players = await Promise.all(["Ada","Dan","Sol"].map(name => storage.createUser({name,email:name+"@example.test",role:"MEMBER"})));
  const team = await storage.createTeam({name:"Aster",leaderId:players[0].id,inviteCode:"ASTER"});
  await storage.updateUserTeam(players[1].id,team.id);
  const app = express();
  setupSecurity(app);
  app.use(express.json());
  app.get("/fixture/:i",async (req,res) => {
    await establishSession(req,(await storage.getUser(players[Number(req.params.i)].id))!);
    res.json({});
  });
  const server = createServer(app);
  await registerRoutes(server,app);
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const root = "http://127.0.0.1:"+(server.address() as {port:number}).port;
  const cookies = await Promise.all(players.map(async (_,i) => (await fetch(root+"/fixture/"+i)).headers.get("set-cookie")!.split(";")[0]));
  const api = (path:string, actor = -1, body?:unknown, extra:Record<string,string> = {}, method = body ? "POST" : "GET") =>
    fetch(root+"/api/"+path,{method,headers:{"Content-Type":"application/json",cookie:cookies[actor] ?? "",...extra},body:JSON.stringify(body)});
  const admin = {"x-admin-password":password};
  const report = "admin/games/12/stats";
  const stats = async () => (await (await api(report,-1,undefined,admin)).json()).sections;
  const weekId = getPuzzleWeekId(12);
  const teamId = team.id;
  const guestId = randomUUID();
  const clue = "editions/s1-e9/clue";
  const play = "puzzles/play";
  const progress = "games/progress";
  assert.equal((await api(report,0)).status,401);
  assert.equal((await api("admin/game-weeks")).status,401);
  assert.equal((await api(clue,0)).status,403);
  // Distinct fixtures for every game, including the two games that normally share targets.
  const english = getWeeklyGameData(13, "en");
  await storage.writeContent("games:12:en", english);
  const editor = "admin/games/12?language=en";
  assert.equal((await api(editor,0)).status,401);
  assert.equal((await (await api(editor,-1,undefined,admin)).json()).wordleWord,english.wordleWord);
  const publicWeek = await (await api("puzzles/content/12?language=en",-1,undefined,{"Accept-Language":"en-US"})).json();
  const romanian = getWeeklyGameData(12);
  for (const field of ["language","wordleWord","targetPuzzle","timelineEvents","connectionsGroups","globleTarget"] as const) {
    assert.deepEqual(publicWeek[field],romanian[field]);
  }
  const start = {weekId,gameType:"WORDLE",isSolved:false};
  process.env.GAME_ANALYTICS_ENABLED = "false";
  await api(play,-1,{...start,guestId});
  assert.equal((await storage.getActivity(weekId)).length,0);
  process.env.GAME_ANALYTICS_ENABLED = "true";
  await Promise.all([0,1,0].map(actor => api(play,actor,{...start,teamId})));
  assert.equal((await stats())[0].starts,1);
  assert.equal((await stats())[0].finished,0);
  assert.equal((await api(play,2,{...start,teamId})).status,403);
  const receipts:string[] = [];
  for (const gameType of gameTypes) {
    const solve = {weekId,gameType,isSolved:true,data:solution(gameType)};
    const wrong = { ...solve, language:"en", data:solution(gameType,13,"en") };
    assert.equal((await api(progress,0,{...wrong,teamId})).status,400,gameType);
    assert.equal((await api(play,-1,{...wrong,guestId})).status,400,gameType);
    assert.equal((await api(progress,0,{...solve,teamId,data:{}})).status,400);
    const attempts = await Promise.all([0,1,0].map(actor => api(progress,actor,{...solve,teamId,solvedByUserId:players[2].id})));
    const winners = await Promise.all(attempts.map(async response => {
      assert.equal(response.status,200);
      return (await response.json()).solvedByUserId;
    }));
    assert.equal(new Set(winners).size,1);
    assert.notEqual(winners[0],players[2].id);
    assert.equal((await api(play,2,solve)).status,200);
    receipts.push((await (await api(play,-1,{...solve,guestId})).json()).receipt);
  }
  assert.equal((await api(clue,1)).status,200);
  assert.equal((await (await api(clue+"?language=en",1)).json()).clue,"Istoria României");
  assert.equal((await api("editions/s1-e10/clue",1)).status,404);
  const headers = {"X-Guest-Id":guestId,"X-Game-Receipts":receipts.join(",")};
  assert.equal((await api(clue,-1,undefined,headers)).status,200);
  assert.equal((await api(clue,-1,undefined,{...headers,"X-Guest-Id":randomUUID()})).status,403);
  const before = await stats();
  assert.equal(before.length,3);
  assert.ok(!JSON.stringify(before).includes("@"));
  assert.ok(!JSON.stringify(before).includes(guestId));
  for (const group of before) {
    assert.equal(group.starts,1);
    assert.equal(group.finished,1);
    assert.equal(group.rows.length,1);
    for (const game of group.totals) assert.deepEqual([game.starts,game.solves],[1,1]);
  }
  assert.equal((await api(progress+"/reset",0,{weekId,teamId})).status,200);
  assert.equal((await api(clue,0)).status,403);
  for (const gameType of gameTypes) {
    const solve = {weekId,gameType,isSolved:true,data:solution(gameType)};
    await api(progress,1,{...solve,teamId});
    await api(play,-1,{...solve,guestId});
  }
  assert.deepEqual(await stats(),before);
  const assign = "admin/editions/s1-e9/game-week";
  assert.equal((await api(assign,-1,{index:null},admin,"PATCH")).status,200);
  assert.equal((await api(clue,1)).status,404);
  assert.equal((await api(assign,-1,{index:"auto"},admin,"PATCH")).status,200);
  assert.equal((await api(clue,1)).status,200);
  t.mock.timers.setTime(+new Date("2026-12-02T22:00Z"));
  assert.equal((await api(clue,1)).status,404);
  assert.equal((await api(play,-1,{...start,guestId})).status,409);
  await storage.expireActivity(new Date("2027-05-01"));
  assert.equal((await storage.getActivity(weekId)).length,0);
  const historical = await stats();
  assert.equal(historical[0].starts,0);
  assert.equal(historical[0].finished,1);
  assert.equal(historical[2].rows.length,0);
});
