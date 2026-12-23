import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { CUSTOM_EVENT_DEFAULT_PRIZES, CUSTOM_EVENT_LOGO_MAX_BYTES, customEventInputSchema, customEventRegistrationKey, type CustomEventInput } from "../shared/custom-events.js";
import { MemStorage, storage } from "./storage.js";
import { saveCustomEvent, removeCustomEvent } from "./custom-events.js";
import { NotificationService } from "./notifications.js";
import { type EmailPayload } from "./email.js";
import { reminderIsDue } from "./scheduler.js";
import { hashPassword, setupSecurity } from "./security.js";
import { registerRoutes } from "./routes.js";
import { setupRequestBodyParsers } from "./request-body.js";
import { pngCrc32 } from "./custom-event-logo.js";

const initialTime = new Date("2026-11-01T10:00:00Z");
const input = (overrides: Partial<CustomEventInput> = {}) => customEventInputSchema.parse({ name: "Hermes", slug: "hermes", title: "Hermes Quiz", subtitle: "A special event", eventDate: "2026-12-25T08:00:00Z", isPublished: true, ...overrides });
const signup = (editionId: string, teamName: string) => ({ editionId, teamName, captainName: "Ana", email: "ana@example.com", memberCount: 4, language: "en" as const });
const partnerLogo = readFileSync(new URL("../tests/fixtures/custom-event-partner.png", import.meta.url));
const logoData = (bytes: Buffer) => `data:image/png;base64,${bytes.toString("base64")}`;
function paddedLogo(targetBytes: number): Buffer {
  const data = Buffer.alloc(targetBytes - partnerLogo.length - 12, 120);
  data.write("Comment\0", 0, "latin1");
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length); chunk.write("tEXt", 4); data.copy(chunk, 8);
  chunk.writeUInt32BE(pngCrc32(chunk.subarray(4, chunk.length - 4)), chunk.length - 4);
  return Buffer.concat([partnerLogo.subarray(0, partnerLogo.length - 12), chunk, partnerLogo.subarray(partnerLogo.length - 12)]);
}

test("custom events cannot replace the team page or its legacy URL", () => {
  for (const slug of ["echipa", "team"]) assert.equal(customEventInputSchema.safeParse({ ...input(), slug }).success, false);
});

test("custom prizes and collaboration default safely, preserve omitted edits and require a name and valid PNG", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const source = new MemStorage();
  const plain = await saveCustomEvent(source, input());
  assert.deepEqual(plain.prizes, CUSTOM_EVENT_DEFAULT_PRIZES);
  assert.equal(plain.isCollaboration, false); assert.equal(plain.collaboratorName, ""); assert.equal(plain.collaboratorLogoData, null);
  await assert.rejects(saveCustomEvent(source, input({ isCollaboration: true }), plain.id), /numele partenerului/);
  await assert.rejects(saveCustomEvent(source, input({ isCollaboration: true, collaboratorName: "Hermes" }), plain.id), /logo PNG/);
  await assert.rejects(saveCustomEvent(source, input({ collaboratorLogoData: "data:image/png;base64,PHN2Zy8+" }), plain.id), /PNG validă/);
  const prizes = { first: { title: "Golden trophy", description: "For the winners" }, second: { title: "Gift card", description: "For second place" }, third: { title: "Coffee", description: "For third place" } };
  const collaboration = await saveCustomEvent(source, input({ prizes, isCollaboration: true, collaboratorName: "Hermes Society", collaboratorLogoData: logoData(partnerLogo) }), plain.id);
  assert.deepEqual(collaboration.prizes, prizes); assert.equal(collaboration.collaboratorLogoData, logoData(partnerLogo));
  const toggled = await saveCustomEvent(source, input({ registrationOpen: false, maxTeams: 12 }), plain.id);
  assert.deepEqual(toggled.prizes, prizes); assert.equal(toggled.isCollaboration, true); assert.equal(toggled.collaboratorName, "Hermes Society"); assert.equal(toggled.collaboratorLogoData, logoData(partnerLogo));
  await assert.rejects(saveCustomEvent(source, input({ collaboratorLogoData: null }), plain.id), /logo PNG/);
  const removed = await saveCustomEvent(source, input({ isCollaboration: false, collaboratorLogoData: null }), plain.id);
  assert.equal(removed.collaboratorLogoData, null); assert.deepEqual(removed.prizes, prizes);
  assert.equal(customEventInputSchema.safeParse({ ...input(), prizes: { ...prizes, first: { title: " ", description: "" } } }).success, false);
});

test("collaboration API protects logo bytes, preserves toggles, handles replacement/removal and accepts a full1MB PNG", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const password = "collaboration-test-admin";
  await storage.setAdminPasswordHash(await hashPassword(password));
  const app = express(); setupSecurity(app); setupRequestBodyParsers(app);
  const server = createServer(app); await registerRoutes(server, app);
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => res.status(error.status || 500).json({ message: error.status ? error.message : "Internal Server Error" }));
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const admin = { "x-admin-password": password };
  const request = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const eventInput = input({ slug: "collaboration", isCollaboration: true, collaboratorName: "Partner", collaboratorLogoData: logoData(partnerLogo), isPublished: false });
  assert.equal((await request("/api/admin/custom-events", "POST", eventInput)).status, 401);
  const created = await request("/api/admin/custom-events", "POST", eventInput, admin);
  assert.equal(created.status, 201); assert.deepEqual(created.body.prizes, CUSTOM_EVENT_DEFAULT_PRIZES);
  assert.equal(created.body.collaboratorLogoData, undefined); assert.ok(!JSON.stringify(created.body).includes("data:image/png"));
  const id = created.body.id, endpoint = `/api/admin/custom-events/${id}`;
  assert.equal((await fetch(base + created.body.collaboratorLogoUrl)).status, 404, "Draft logo is private");
  assert.equal((await request(endpoint + "/collaborator-logo")).status, 401);
  assert.equal((await request(endpoint + "/collaborator-logo", "GET", undefined, admin)).body.dataUrl, logoData(partnerLogo));
  const enabled = await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), maxTeams: 3 }, admin);
  assert.equal(enabled.status, 200); assert.equal(enabled.body.isCollaboration, true, "Old-style event edits retain collaboration settings");
  const publicView = await request("/api/custom-events/collaboration");
  assert.ok(!JSON.stringify(publicView.body).includes("data:image/png"));
  const image = await fetch(base + publicView.body.event.collaboratorLogoUrl);
  assert.equal(image.status, 200); assert.equal(image.headers.get("content-type"), "image/png"); assert.equal(image.headers.get("cache-control"), "no-store");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), partnerLogo, "Served pixels and alpha bytes are unchanged");
  assert.equal((await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), collaboratorLogoData: "data:image/png;base64,PHN2Zy8+" }, admin)).status, 400);
  t.mock.timers.setTime(initialTime.getTime() + 1);
  const largeLogo = paddedLogo(CUSTOM_EVENT_LOGO_MAX_BYTES);
  const replaced = await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), collaboratorLogoData: logoData(largeLogo) }, admin);
  assert.equal(replaced.status, 200, "A full1MB PNG reaches the dedicated JSON parser");
  assert.notEqual(replaced.body.collaboratorLogoUrl, enabled.body.collaboratorLogoUrl);
  assert.equal(Buffer.from(await (await fetch(base + replaced.body.collaboratorLogoUrl)).arrayBuffer()).length, CUSTOM_EVENT_LOGO_MAX_BYTES);
  assert.equal((await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), collaboratorLogoData: logoData(paddedLogo(CUSTOM_EVENT_LOGO_MAX_BYTES + 1)) }, admin)).status, 400);
  assert.equal((await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), padding: "x".repeat(1600 * 1024) }, admin)).status, 413);
  assert.equal((await request("/api/auth/register", "POST", { padding: "x".repeat(110 * 1024) })).status, 413, "Other API routes retain their100KB limit");
  const disabled = await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), isCollaboration: false }, admin);
  assert.equal(disabled.status, 200); assert.equal(disabled.body.collaboratorLogoUrl, null);
  assert.equal((await fetch(base + replaced.body.collaboratorLogoUrl)).status, 404);
  assert.equal((await request(endpoint + "/collaborator-logo", "GET", undefined, admin)).body.dataUrl, logoData(largeLogo), "Disabling collaboration retains the owner's uploaded logo");
  assert.equal((await request(endpoint, "PATCH", { ...input({ slug: "collaboration" }), collaboratorLogoData: null }, admin)).status, 200);
  assert.equal((await request(endpoint + "/collaborator-logo", "GET", undefined, admin)).body.dataUrl, null);
});

test("custom capacity only grows on approval or edit and stays isolated from weekly editions", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const source = new MemStorage();
  const event = await saveCustomEvent(source, input({ maxTeams: 10 }));
  const key = customEventRegistrationKey(event.id);
  const registrations = await Promise.all(Array.from({ length: 20 }, (_, i) => source.createRegistrationWithinCapacity(signup(key, `Team ${i}`), 999)));
  assert.equal(registrations.filter(item => item.status === "CONFIRMED").length, 10);
  assert.equal(registrations.filter(item => item.status === "WAITLISTED").length, 10);
  assert.equal((await source.getCustomEvent(event.id))?.maxTeams, 10);
  assert.equal(await source.getEditionCapacityOverride(key), undefined);
  assert.ok(registrations.every(item => item.eventDate?.toISOString() === event.eventDate.toISOString()));
  await source.approveRegistration(registrations[10].id);
  assert.equal((await source.getCustomEvent(event.id))?.maxTeams, 11);
  await assert.rejects(saveCustomEvent(source, input({ maxTeams: 9 }), event.id), /Capacitatea/);
  await saveCustomEvent(source, input({ maxTeams: 16 }), event.id);
  assert.equal((await source.getRegistrations(key)).filter(item => item.status === "CONFIRMED").length, 16, "Increasing capacity automatically fills five extra tables");
  await Promise.all(registrations.filter(item => item.status === "WAITLISTED").map(item => source.approveRegistration(item.id)));
  assert.equal((await source.getRegistrations(key)).filter(item => item.status === "CONFIRMED").length, 20);
  assert.equal((await source.getCustomEvent(event.id))?.maxTeams, 20);
  await assert.rejects(source.createRegistrationWithinCapacity(signup(key, "  TEAM 0  "), 10), /DUPLICATE/);
  const otherEvent = await saveCustomEvent(source, input({ slug: "christmas" }));
  assert.equal((await source.createRegistrationWithinCapacity(signup(customEventRegistrationKey(otherEvent.id), "Team 0"), 10)).status, "CONFIRMED");
  assert.equal((await source.createRegistrationWithinCapacity(signup("s1-e1", "Team 0"), 10)).status, "CONFIRMED");
  assert.equal((await source.getRegistrations("s1-e1")).length, 1);
});

test("custom lifecycle protects slugs, prevents closed signups, preserves registered events and reschedules bookings", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const source = new MemStorage();
  const draft = await saveCustomEvent(source, input({ isPublished: false }));
  const key = customEventRegistrationKey(draft.id);
  await assert.rejects(source.createRegistrationWithinCapacity(signup(key, "Draft team"), 10), /EVENT_CLOSED/);
  await assert.rejects(saveCustomEvent(source, input()), /deja folosită/);
  const published = await saveCustomEvent(source, input(), draft.id);
  const registration = await source.createRegistrationWithinCapacity(signup(key, "Published team"), 10);
  await source.markConfirmationQueued(registration.id); await source.markReminderSent(registration.id);
  await assert.rejects(removeCustomEvent(source, draft.id), /are înscrieri/);
  const rescheduled = await saveCustomEvent(source, input({ eventDate: "2026-12-26T08:00:00Z", maxTeams: 4 }), draft.id);
  assert.equal(rescheduled.createdAt.toISOString(), published.createdAt.toISOString());
  assert.equal((await source.getRegistration(registration.id))?.eventDate?.toISOString(), rescheduled.eventDate.toISOString());
  assert.equal((await source.getRegistration(registration.id))?.reminderSent, false);
  assert.equal((await source.getRegistration(registration.id))?.confirmationQueued, true);
  await saveCustomEvent(source, input({ registrationOpen: false }), draft.id);
  await assert.rejects(source.createRegistrationWithinCapacity(signup(key, "Closed team"), 10), /EVENT_CLOSED/);
  await saveCustomEvent(source, input({ eventDate: "2026-10-01T08:00:00Z" }), draft.id);
  await assert.rejects(source.createRegistrationWithinCapacity(signup(key, "Past team"), 10), /EVENT_CLOSED/);
  const empty = await saveCustomEvent(source, input({ slug: "empty" }));
  assert.equal(await removeCustomEvent(source, empty.id), true);
  assert.equal(await source.getCustomEvent(empty.id), undefined);
});

test("custom emails reflect current details, pause unpublished events, and issue fresh reminders after rescheduling", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const source = new MemStorage();
  const event = await saveCustomEvent(source, input({ venue: "Hermes Hall", address: "Custom street 12", feeLabel: "25 lei / team" }));
  const key = customEventRegistrationKey(event.id);
  const registration = await source.createRegistrationWithinCapacity(signup(key, "A <script> & B"), 10);
  const sent: EmailPayload[] = [];
  const service = new NotificationService(source, async payload => { sent.push(payload); return { success: true }; }, null);
  await service.queue(registration, "confirmation"); await source.markConfirmationQueued(registration.id);
  await saveCustomEvent(source, input({ isPublished: false, venue: "Updated Hall", address: "New address", feeLabel: "Free", slug: "renamed" }), event.id);
  assert.deepEqual(await service.deliver(registration.id), { sent: 0, failed: 0 });
  assert.equal((await service.listDeliveries())[0].cancelledAt, null, "Unpublishing pauses rather than destroys mail");
  await saveCustomEvent(source, input({ venue: "Updated Hall", address: "New address", feeLabel: "Free", slug: "renamed" }), event.id);
  await service.deliver(registration.id);
  assert.equal(sent.length, 2);
  assert.match(sent[1].text,/Updated Hall/);
  assert.match(sent[0].text, /Hermes.*\n.*25 December 2026 at 10:00/s);
  assert.match(sent[0].text, /Updated Hall · New address/);
  assert.match(sent[0].text, /Entry fee: Free/);
  assert.match(sent[0].text, /https:\/\/transilvaniatrivia.ro\/renamed/);
  assert.ok(!sent[0].html.includes("<script>"));
  assert.ok(!sent[0].text.includes("Insomnia") && !sent[0].text.includes("10 LEI"));
  assert.equal(reminderIsDue(registration, new Date("2026-12-24T07:59:59Z")), false);
  assert.equal(reminderIsDue(registration, new Date("2026-12-24T08:00:00Z")), false, "No prior-day reminder");
  assert.equal(reminderIsDue(registration, new Date("2026-12-25T07:59:59Z")), false, "Morning event precedes noon");
  for(const day of [26,27,26]){
    await saveCustomEvent(source,input({eventDate:`2026-12-${day}T18:00:00Z`}),event.id);
    await service.refreshCustomEvent(event.id);
    const current=(await source.getRegistration(registration.id))!;
    assert.equal(await service.reminderComplete(registration.id),false);
    const now=new Date(`2026-12-${day}T10:00:00Z`);
    assert.equal(reminderIsDue(current,now),true);
    await service.queue(current,"reminder",now);
    await service.deliver(current.id,now);
    assert.equal(await service.reminderComplete(current.id),true);
    assert.match(sent.at(-1)!.text,new RegExp(day+" December 2026 at 20:00"));
  }
  assert.equal(sent.filter(item=>item.subject.startsWith("See you tonight")).length,3);
});

test("custom APIs enforce authorization, publication/privacy, fixed approval capacity and captain ownership", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const password = "custom-events-test-admin";
  await storage.setAdminPasswordHash(await hashPassword(password));
  const app = express(); setupSecurity(app); app.use(express.json());
  const server = createServer(app); await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const request = async (path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
  };
  const admin = { "x-admin-password": password };
  assert.equal((await request("/api/admin/custom-events")).status, 401);
  assert.equal((await request("/api/admin/custom-events", "POST", input())).status, 401);
  for (const slug of ["admin", "api", "cont", "bad/route"]) assert.equal((await request("/api/admin/custom-events", "POST", { ...input(), slug }, admin)).status, 400);
  const created = await request("/api/admin/custom-events", "POST", input({ isPublished: false, maxTeams: 1 }), admin);
  assert.equal(created.status, 201);
  const id = created.body.id, key = customEventRegistrationKey(id);
  assert.equal((await request("/api/custom-events/hermes")).status, 404);
  assert.equal((await request("/api/registrations/active?editionId=" + encodeURIComponent(key))).status, 404);
  assert.equal((await request("/api/custom-events/hermes/registrations", "POST", signup(key, "Draft"))).status, 404);
  assert.equal((await request(`/api/admin/custom-events/${id}`, "PATCH", input({ maxTeams: 1 }), admin)).status, 200);
  assert.equal((await request("/api/admin/custom-events", "POST", input(), admin)).status, 409);
  const first = await request("/api/custom-events/hermes/registrations", "POST", { ...signup("s1-e1", "First"), eventDate: "1900-01-01T00:00:00Z", status: "WAITLISTED" });
  assert.equal(first.status, 201); assert.equal(first.body.status, "CONFIRMED"); assert.equal(first.body.editionId, key); assert.equal(first.body.eventDate, input().eventDate.replace("Z", ".000Z"));
  const waiting = await request("/api/custom-events/hermes/registrations", "POST", signup(key, "Waiting"));
  assert.equal(waiting.status, 201); assert.equal(waiting.body.status, "WAITLISTED");
  const publicPage = await request("/api/custom-events/hermes");
  assert.equal(publicPage.body.confirmedCount, 1); assert.equal(publicPage.body.waitlistCount, 1); assert.equal(publicPage.body.isFull, true);
  assert.equal(publicPage.body.teams.length, 1); assert.ok(!JSON.stringify(publicPage.body).includes("ana@example.com"));
  assert.equal((await request("/api/registrations", "POST", signup(key, "Bypass"))).status, 400);
  assert.equal((await request(`/api/admin/registrations/${waiting.body.id}/approve`, "POST", {})).status, 401);
  assert.equal((await request(`/api/admin/registrations/${waiting.body.id}/approve`, "POST", {}, admin)).status, 200);
  assert.equal((await request(`/api/admin/custom-events/${id}`, "PATCH", input({ maxTeams: 1 }), admin)).status, 409);
  assert.equal((await request(`/api/admin/registrations/${waiting.body.id}`, "PATCH", { teamName: "First" }, admin)).status, 409);
  const captain = await request("/api/auth/register", "POST", { name: "Captain", email: "captain@custom.example", password: "password123" });
  const captainSession = { cookie: captain.cookie };
  const team = await request("/api/teams", "POST", { name: "Linked team" }, captainSession);
  assert.equal((await request("/api/custom-events/hermes/registrations", "POST", { ...signup(key, team.body.name), teamId: team.body.id })).status, 401);
  const member = await request("/api/auth/register", "POST", { name: "Member", email: "member@custom.example", password: "password123" });
  assert.equal((await request("/api/custom-events/hermes/registrations", "POST", { ...signup(key, team.body.name), teamId: team.body.id }, { cookie: member.cookie })).status, 403);
  const originalMutation = storage.withTeamMutation.bind(storage);
  let entered!: () => void;
  const queued = new Promise<void>(resolve => { entered = resolve; });
  const waitingMutation = t.mock.method(storage, "withTeamMutation", async operation => { entered(); return originalMutation(operation); });
  let formerCaptainAttempt!: ReturnType<typeof request>;
  await originalMutation(async source => {
    formerCaptainAttempt = request("/api/custom-events/hermes/registrations", "POST", { ...signup(key, team.body.name), teamId: team.body.id }, captainSession);
    await queued;
    const newCaptain = (await source.getUserByEmail("member@custom.example"))!;
    await source.updateUserTeam(newCaptain.id, team.body.id, "TEAM_LEADER");
    await source.updateTeam(team.body.id, { leaderId: newCaptain.id });
  });
  waitingMutation.mock.restore();
  assert.equal((await formerCaptainAttempt).status, 403, "Leadership changes are rechecked inside the team mutation lock");
  await originalMutation(async source => { await source.updateTeam(team.body.id, { leaderId: (await source.getUserByEmail("captain@custom.example"))!.id }); });
  const linked = await request("/api/custom-events/hermes/registrations", "POST", { ...signup(key, "Forged team"), teamId: team.body.id }, captainSession);
  assert.equal(linked.status, 201); assert.equal(linked.body.teamName, team.body.name); assert.equal(linked.body.captainName, "Captain"); assert.equal(linked.body.email, "captain@custom.example");
  assert.equal((await request("/api/teams/me/registrations", "GET", undefined, captainSession)).body[0].editionId, key);
  assert.equal((await request(`/api/admin/custom-events/${id}`, "DELETE", undefined, admin)).status, 409);
  assert.equal((await request(`/api/admin/custom-events/${id}`, "PATCH", input({ maxTeams: 2, registrationOpen: false }), admin)).status, 200);
  assert.equal((await request("/api/custom-events/hermes")).body.registrationClosed, true);
  assert.equal((await request("/api/custom-events/hermes/registrations", "POST", signup(key, "Closed signup"))).status, 409);
  assert.equal((await request(`/api/admin/custom-events/${id}`, "PATCH", input({ maxTeams: 2, isPublished: false }), admin)).status, 200);
  assert.equal((await request("/api/registrations/active?editionId=" + encodeURIComponent(key))).status, 404);
  const owned = await request("/api/admin/custom-events", "GET", undefined, admin);
  const ownedEvent = owned.body.find((item: { id: string }) => item.id === id);
  assert.equal((await request("/api/teams/me/registrations","GET",undefined,captainSession)).body[0].status,"WAITLISTED");
  for (let attempt=0;attempt<2;attempt++) {
    assert.equal((await request("/api/admin/editions/"+key+"/cancel","POST",{confirm:key},admin)).status,200);
  }
  assert.equal((await request("/api/teams/me/registrations","GET",undefined,captainSession)).body[0].status,"CANCELLED");
  assert.equal((await request("/api/admin/custom-events/"+id,"PATCH",input(),admin)).status,409);
  const notices=(await new NotificationService(storage,async()=>({success:true}),null).listDeliveries())
    .filter(row=>row.context?.editionId===key && row.kind==="event-cancelled");
  assert.equal(notices.length,4,"Two guests plus captain and member receive cancellation receipts");
  assert.ok(notices.every(d=>!d.payload.text.includes("rezervare#")));
  assert.equal(ownedEvent.registrations.length, 3); assert.ok(ownedEvent.registrations.some((item: any) => item.email === "captain@custom.example"));
});

test("special-event organizer alerts follow a pending date change and are sent once per waiting team", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: initialTime });
  const source = new MemStorage();
  const event = await saveCustomEvent(source, input({ maxTeams: 1 }));
  const key = customEventRegistrationKey(event.id);
  await source.createRegistrationWithinCapacity(signup(key, "First"), 1);
  const waiting = await source.createRegistrationWithinCapacity(signup(key, "Second & Third"), 1);
  const sent: EmailPayload[] = [];
  const service = new NotificationService(source, async payload => { sent.push(payload); return { success: true }; }, null);
  await service.queue(waiting, "waitlist");
  for (const day of [26, 27]) {
    await saveCustomEvent(source, input({ maxTeams: 1, eventDate: `2026-12-${day}T08:00:00Z` }), event.id);
    await service.refreshCustomEvent(event.id);
    await service.deliver(waiting.id);
  }
  const alerts = sent.filter(message => message.to === "contact@transilvaniatrivia.ro");
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].text, /Hermes.*26/);
  assert.match(alerts[0].html, /Second &amp; Third/);
  assert.equal(sent.filter(message => message.to === "ana@example.com" && message.text.includes("Second & Third")).length, 2);
});
