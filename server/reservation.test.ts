import test from "node:test";
import assert from "node:assert/strict";
import { MemStorage, storage } from "./storage.js";
import { TeamService } from "./team-service.js";
import { NotificationService } from "./notifications.js";
import { notificationPass } from "./scheduler.js";
import { cutoff, eventHour, reminderIsDue, reschedule } from "./booking-mail.js";
import { editBooking, removeBooking } from "./booking.js";
import { authorizeBooking, managementUrl } from "./booking-access.js";
import { buildEventEmail, type EmailPayload } from "./email.js";
import { defaultWebsite } from "../shared/website.js";
import { setupSecurity } from "./security.js";
import express from "express";
import { createServer } from "node:http";
import { registerRoutes } from "./routes.js";
import { gameTypes, getPuzzleWeekId, getRealCurrentWeekIndex } from "../shared/puzzle-week.js";

const eventDate = new Date("2027-07-07T17:00:00Z");
const before = new Date("2027-07-06T09:00:00Z");
const noon = new Date("2027-07-07T09:00:00Z");
const booking = (teamName: string, editionId = "wednesday") => ({ teamName, editionId, eventDate, captainName: "Ana", memberCount: 1, email: teamName.toLowerCase() + "@example.test" });
const token = (p: EmailPayload) => p.text.split("/api/rezervare#")[1].split(/\s/)[0];

test("Wednesday summer and winter boundaries, earlier starts and late confirmations", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const source = new MemStorage();
  const r = await source.createRegistration(booking("Test"));
  for (const [date, utc] of [["2027-07-07T17:00Z", 9], ["2027-01-06T18:00Z", 10]] as const) {
    const eventDate = new Date(date);
    const midday = eventHour(eventDate, 12);
    assert.equal(midday.getUTCHours(), utc);
    assert.equal(cutoff(eventDate).getUTCHours(), utc + 7);
    for (const delta of [-1, 0, 1]) {
      const confirmedAt = new Date(+midday - 1);
      const now = new Date(+midday + delta);
      assert.equal(reminderIsDue({ ...r, eventDate, confirmedAt }, now), delta >= 0);
      assert.equal(reminderIsDue({ ...r, eventDate, confirmedAt: now }, new Date(+midday + 3000)), delta < 0);
    }
    assert.equal(reminderIsDue({ ...r, eventDate, confirmedAt: before }, eventDate), false);
  }
  assert.equal(+cutoff(new Date("2027-07-07T14:00Z")), Date.parse("2027-07-07T14:00Z"));
});

test("no traffic after booking, missed noon, simultaneous runs, delayed and late confirmations", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const source = new MemStorage();
  const sent: EmailPayload[] = [];
  const sender = async (p: EmailPayload) => { sent.push(p); return { success: true } };
  const mail = new NotificationService(source, sender, null);
  const other = new NotificationService(source, sender, null);
  const early = await source.createRegistrationWithinCapacity(booking("Early"), 10);
  await mail.deliver(early.id);
  await source.createRegistrationWithinCapacity(booking("Delayed"), 10);
  const waiting = await source.createRegistration({ ...booking("Promotion"), status: "WAITLISTED" });
  t.mock.timers.setTime(+noon);
  await source.approveRegistration(waiting.id);
  await source.createRegistrationWithinCapacity(booking("Late"), 10);
  const catchup = new Date(+noon + 2 * 3600000);
  t.mock.timers.setTime(+catchup);
  await Promise.all([notificationPass(source, mail, catchup), notificationPass(source, other, catchup)]);
  await notificationPass(source, mail, new Date(+catchup + 60000));
  assert.deepEqual(sent.filter(p => p.subject.startsWith("Ne vedem")).map(p => p.to), [early.email]);
  assert.equal(sent.filter(p => p.subject.startsWith("S-a eliberat")).length, 1);
  assert.equal(sent.filter(p => p.subject.startsWith("Masa voastră")).length, 3);
  assert.equal(sent.filter(p=>p.subject.startsWith("Promovare manuală")).length,1);
  assert.ok(sent.filter(p=>p.to.endsWith("@example.test")).every(p => p.text.includes("19:45 · 20:00") && p.text.includes("10 lei/persoană") && p.text.includes("cash sau card")));
  assert.equal((await source.getRegistration(early.id))!.reminderSent, true);
});

test("membership changes revoke owner links, member copies stay private and rescheduling rotates access", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const source = new MemStorage(), sent: EmailPayload[] = [];
  const a = await source.createUser({ name: "Ana", email: "a@example.test", role: "MEMBER" });
  const b = await source.createUser({ name: "Dan", email: "b@example.test", role: "MEMBER" });
  const teams = new TeamService(source);
  const team = await teams.create(a.id, "Wolves");
  await teams.join(b.id, team.inviteCode);
  const r = await source.createRegistrationWithinCapacity({ ...booking("Wolves"), teamId: team.id, email: a.email }, 10);
  const mail = new NotificationService(source, async p => { sent.push(p); return { success: true } }, null);
  await mail.deliver(r.id);
  assert.equal(sent.length, 2);
  assert.ok(!JSON.stringify(sent[1]).includes("rezervare#"));
  const old = token(sent[0]);
  assert.ok(await authorizeBooking(source, old, before));
  assert.equal(await authorizeBooking(source, old, new Date(+eventDate + 86400000)), undefined);
  await teams.transfer(a.id, team.id, b.id);
  assert.equal(await authorizeBooking(source, old, before), undefined);
  await mail.deliver(r.id);
  assert.equal(sent.at(-1)?.to, b.email);
  const current = token(sent.at(-1)!);
  await source.withEditionMutation(r.editionId, tx => reschedule(tx, r.editionId, new Date(+eventDate + 86400000), defaultWebsite.venue));
  await mail.deliver();
  assert.equal(await authorizeBooking(source, current, before), undefined);
  assert.ok(await authorizeBooking(source, token(sent.find(p => p.to === b.email && p.subject.startsWith("S-au"))!), before));
  assert.ok(sent.filter(p => p.subject.startsWith("S-au") && p.to === a.email).every(p => !JSON.stringify(p).includes("rezervare#")));
  assert.equal(sent.filter(p => p.subject.startsWith("S-au")).length, 2);
  assert.ok(!JSON.stringify(await mail.listDeliveries()).includes("rezervare#"));
});

test("FIFO tie, waiting edit, withdrawal, late organizer release and failed promotion retry", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const source = new MemStorage();
  await source.setEditionCapacityOverride("wednesday", 1);
  const [first, ...rest] = await Promise.all(["First", "One", "Two", "Three"].map(n => source.createRegistrationWithinCapacity(booking(n), 1)));
  const [oldest, next, last] = rest.sort((a, b) => a.id.localeCompare(b.id));
  const size = await editBooking(source, oldest, { memberCount: 6 });
  assert.equal(+size.registeredAt, +oldest.registeredAt);
  assert.equal(size.status, "WAITLISTED");
  await editBooking(source, size, { memberCount: 6 });
  assert.equal([...source.memoryMail.values()].filter(i => i.kind === "headcount").length, 1);
  await removeBooking(source, last.id);
  assert.equal((await source.getRegistration(oldest.id))?.status, "WAITLISTED");
  t.mock.timers.setTime(+cutoff(eventDate));
  await Promise.all([removeBooking(source, first.id), removeBooking(source, first.id), source.createRegistrationWithinCapacity(booking("New"), 1)]);
  assert.equal((await source.getRegistration(oldest.id))?.status, "CONFIRMED");
  assert.equal((await source.getRegistration(next.id))?.status, "WAITLISTED");
  const sent: EmailPayload[] = [], ids: string[] = [];
  const mail = new NotificationService(source, async (p, id) => {
    sent.push(p);
    if (p.subject.startsWith("S-a eliberat")) ids.push(id!);
    return { success: !p.subject.startsWith("S-a eliberat") || ids.length > 1 };
  }, null);
  await mail.deliver();
  await mail.deliver(undefined, new Date(Date.now() + 61000));
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  assert.equal(sent.filter(p => p.text.includes("PROMOVARE TÂRZIE")).length, 1);
  assert.ok(sent.every(p => !p.text.includes("rezervare#")));
  assert.equal(sent.filter(p => p.subject === "Rezervarea a fost anulată").length, 1);
  assert.equal(sent.filter(p => p.subject === "Înscrierea a fost retrasă").length, 1);
  assert.equal((await source.getRegistrations()).filter(r => r.status === "CONFIRMED").length, 1);
});

test("the five actual solve records drive credit, missing names fall back without analytics", async () => {
  const now = new Date("2026-10-02T10:00Z"), source = new MemStorage();
  const user = await source.createUser({ name: "Ana <Test>", email: "ana@example.test", role: "MEMBER" });
  const team = await source.createTeam({ name: "Lupii", leaderId: user.id, inviteCode: "TRIVIA" });
  const weekId = getPuzzleWeekId(getRealCurrentWeekIndex(now));
  for (const [i, gameType] of gameTypes.entries()) await source.savePuzzleProgress({ gameType, editionId: weekId, teamId: team.id, isSolved: true, solvedByUserId: i === 0 ? user.id : "missing" });
  const service = new NotificationService(source, async () => ({ success: true }), null);
  await service.queueGamesCompleted(team.id, weekId, now);
  const [{ payload }] = await service.listDeliveries();
  assert.match(payload.text, /Wordle · Ana <Test>/);
  assert.equal(payload.text.match(/Rezolvat în echipă/g)?.length, 4);
  assert.ok(!payload.html.includes("<Test>"));
  assert.ok(!payload.text.includes(user.email));
  const sample = buildEventEmail("confirmation", { ...booking("Team"), isCaptain: false, name: "Ana", games: true, manageUrl: "private" });
  assert.ok(sample.text.includes("#games") && !sample.html.includes("private"));
});

test("scanner requests, strict updates, stale submissions, cancellation race and inclusive cutoff over HTTP", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const app = express(); setupSecurity(app); app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const port = (server.address() as { port: number }).port;
  const base = "http://127.0.0.1:" + port + "/api/rezervare";
  const request = async (key: string, body?: object) => fetch(base + "/date", { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify(body) });
  const r = await storage.createRegistration(booking("Contact"));
  const key = (await managementUrl(storage, r, r.email, before))!.split("#")[1];
  for (const method of ["GET", "HEAD"]) {
    const scan = await fetch(base, { method });
    assert.equal(scan.headers.get("referrer-policy"), "no-referrer");
    assert.ok(!(await scan.text()).includes(r.teamName));
  }
  assert.equal((await request("bad")).status, 404);
  assert.equal((await request(key, { action: "cancel", version: 1 })).status, 400);
  const edit = { version: 1, action: "update", memberCount: 6 };
  for (const bad of [{ memberCount: 7 }, { teamName: "Other" }, { memberCount: 0 }, { email: "test@example.test" }]) assert.equal((await request(key, { ...edit, ...bad })).status, 400);
  const race = await Promise.all([request(key, edit), request(key, edit)]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  assert.equal((await storage.getRegistration(r.id))?.memberCount, 6);
  const cancel = { action: "cancel", confirm: true, version: 2 };
  const results = await Promise.all([request(key, cancel), request(key, cancel)]);
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.equal((await request(key)).status, 404);
  const another = await storage.createRegistration(booking("Timer"));
  const link = (await managementUrl(storage, another, another.email, before))!.split("#")[1];
  t.mock.timers.setTime(+cutoff(eventDate) - 1000);
  assert.equal((await request(link, edit)).status, 200);
  for (const delta of [0, 1, 1000]) {
    t.mock.timers.setTime(+cutoff(eventDate) + delta);
    assert.equal((await (await request(link)).json()).closed, true);
    assert.equal((await request(link, cancel)).status, 409);
  }
});
test("configured 12, 15, 20 stages survive releases and a failed size increase", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const source = new MemStorage();
  await source.writeContent("calendar", {
    editions: [{ id: "wednesday", seasonNumber: 1, instant: eventDate.toISOString(), capacity: { mode: "season" } }],
    seasons: [{ number: 1, capacityRules: { initial: 12, secondAt: 11, second: 15, thirdAt: 14, third: 20 } }]
  });
  for (let i = 1; i <= 21; i++) {
    const r = await source.createRegistrationWithinCapacity(booking("Stage" + i), 12);
    assert.equal(await source.getEditionCapacityOverride("wednesday"), i < 11 ? 12 : i < 14 ? 15 : 20);
    assert.equal(r.status, i === 21 ? "WAITLISTED" : "CONFIRMED");
  }
  const [first, second] = await source.getRegistrations();
  await source.withEditionMutation("wednesday", tx => editBooking(tx, first, { memberCount: 6 }));
  await editBooking(source, (await source.getRegistration(first.id))!, { memberCount: 1 });
  assert.equal((await source.getRegistrations()).filter(r => r.status === "WAITLISTED").length, 1);
  await assert.rejects(editBooking(source, second, { memberCount: 7 }));
  assert.equal((await source.getRegistration(second.id))?.memberCount, 1);
  await removeBooking(source, first.id);
  assert.equal(await source.getEditionCapacityOverride("wednesday"), 20);
  assert.equal((await source.getRegistrations()).filter(r => r.status === "CONFIRMED").length, 20);
});

test("unknown provider responses stay separate from rejection and age out of automatic retries", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const source = new MemStorage();
  const r = await source.createRegistrationWithinCapacity(booking("Unknown"), 10);
  let attempts = 0;
  const mail = new NotificationService(source, async () => { attempts++; throw new Error("sensitive provider response") }, null);
  await mail.deliver(r.id);
  assert.equal((await mail.listDeliveries())[0].outcome, "unknown");
  assert.ok(!JSON.stringify(await mail.listDeliveries()).includes("sensitive"));
  await mail.deliver(r.id, new Date(+before + 24 * 3600000));
  assert.equal(attempts, 1);
});

test("only the edition linked to the active playable week gets a games invitation", async t => {
  const now = new Date("2026-10-02T10:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  const source = new MemStorage();
  const eventDate = new Date("2026-10-06T17:00Z");
  await source.createRegistrationWithinCapacity({ ...booking("Quiz", "s1-e1"), eventDate }, 10);
  await source.createRegistrationWithinCapacity({ ...booking("Other", "s1-e2"), eventDate: new Date("2026-10-13T17:00Z") }, 10);
  const items = [...source.memoryMail.values()];
  assert.match(items[0].payload.text, /Descoperă jocurile →/);
  assert.doesNotMatch(items[1].payload.text, /#games/);
});

test("event cancellation blocks subsequent promotion, individual cancellation and reminder jobs", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: before });
  const { hashPassword } = await import("./security.js");
  const password = "local-calendar-cancel";
  await storage.setAdminPasswordHash(await hashPassword(password));
  const app = express(); setupSecurity(app); app.use(express.json());
  const server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + (server.address() as { port: number }).port + "/api";
  const editionId = "cancel-test";
  await storage.writeContent("calendar", { editions: [{ id: editionId, instant: eventDate.toISOString(), seasonNumber: 1, capacity: { mode: "fixed", maxTeams: 1 } }], seasons: [{ number: 1 }] });
  const first = await storage.createRegistrationWithinCapacity(booking("First", editionId), 1);
  const second = await storage.createRegistrationWithinCapacity(booking("Second", editionId), 1);
  const cancel = (pass: string) => fetch(base + "/admin/editions/" + editionId + "/cancel", { method: "POST", headers: { "x-admin-password": pass, "content-type": "application/json" }, body: JSON.stringify({ confirm: editionId }) });
  assert.equal((await cancel("")).status, 401);
  assert.equal((await cancel(password)).status, 200);
  assert.equal((await cancel(password)).status, 200);
  assert.equal((await fetch(base+"/registrations/active?editionId="+editionId)).status,404);
  await assert.rejects(storage.approveRegistration(second.id), /EVENT_CLOSED/);
  await assert.rejects(storage.createRegistrationWithinCapacity(booking("Later", editionId), 1));
  await removeBooking(storage, first.id);
  assert.equal((await storage.getRegistration(second.id))?.status, "WAITLISTED");
  const mail = new NotificationService(storage, async () => ({ success: true }), null);
  await notificationPass(storage, mail, noon);
  const deliveries = (await mail.listDeliveries()).filter(x => x.context?.editionId === editionId && !x.cancelledAt);
  assert.deepEqual(deliveries.map(x => x.kind), ["event-cancelled", "event-cancelled"]);
  assert.ok(deliveries.every(x => !x.payload.text.includes("Gestionează")));
});

test("two simultaneous releases fill exactly two places, each with a separate durable organiser alert", async t => {
  t.mock.timers.enable({ apis:["Date"], now:before });
  const source = new MemStorage();
  await source.setEditionCapacityOverride("wednesday",2);
  const [a,b,...queue] = await Promise.all(["a","b","c","d","e"].map(name => source.createRegistrationWithinCapacity(booking(name),2)));
  queue.sort((a,b)=>a.id.localeCompare(b.id));
  await Promise.all([removeBooking(source,a.id), removeBooking(source,b.id)]);
  const rows = await source.getRegistrations();
  assert.deepEqual(rows.filter(r=>r.status==="CONFIRMED").map(r=>r.id).sort(), queue.slice(0,2).map(r=>r.id));
  for (const kind of ["promotion","promotion-admin"]) {
    assert.equal([...source.memoryMail.values()].filter(item=>item.kind===kind).length,2);
  }
});
