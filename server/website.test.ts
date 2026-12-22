import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { readFile } from "node:fs/promises";
import { registerRoutes } from "./routes.js";
import { setupSecurity, hashPassword } from "./security.js";
import { setupRequestBodyParsers } from "./request-body.js";
import { MemStorage, storage } from "./storage.js";
import { NotificationService } from "./notifications.js";
import { publishedSite } from "./website.js";
import { defaultWebsite, displayVenue, renderCopy, prizeGiftIcon, venueMapUrl, type Library } from "../shared/website.js";
import { buildEventEmail } from "./email.js";

test("venue searches keep Romanian addresses and special characters in one safe query", () => {
  const url = new URL(venueMapUrl(defaultWebsite.venue)!);
  assert.equal(url.origin + url.pathname, "https://www.google.com/maps/search/");
  assert.deepEqual([...url.searchParams], [["api","1"],["query","CinCin, Str. Observatorului 32-34, Cluj-Napoca, Romania"]]);
  const venue = {name:"Café A & B",short:"Café",address:"Str. Școlii 5 #2, Sibiu, România"};
  assert.equal(new URL(venueMapUrl(venue)!).searchParams.get("query"),venue.name + ", " + venue.address);
  assert.equal(venueMapUrl({...venue, address:" "}),null);
  assert.equal(venueMapUrl({...venue, name:" "}),null);
});

test("saved prize presets take precedence over the neutral fallback without changing history", async () => {
  const source = new MemStorage();
  const fallback = await publishedSite(source);
  assert.equal(fallback.prizes[1].image,prizeGiftIcon);
  assert.equal(fallback.prizes[1].title.ro,"Bere pentru echipă");
  const saved = structuredClone(fallback);
  saved.prizes[1].title.ro = "Premiu istoric";
  saved.prizes[1].image = "/prize_beer.webp";
  await source.writeContent("website",saved);
  assert.deepEqual(await publishedSite(source),saved);
  assert.equal(defaultWebsite.prizes[1].image,prizeGiftIcon);
});

test("CinCin keeps its brand spelling in sentences and follows all-caps headings", () => {
  const saved = { ...defaultWebsite.venue, name: "CINCIN", short: "CINCIN" };
  const venue = displayVenue(saved);
  assert.deepEqual(venue, defaultWebsite.venue);
  assert.equal(renderCopy(defaultWebsite.title, venue, "ro"), "QUIZ SĂPTĂMÂNAL LA CINCIN");
  assert.equal(renderCopy(defaultWebsite.prizes[2].description, venue, "en"), "A round of shots at CinCin to celebrate bronze.");
  const email = buildEventEmail("reminder", {
    venue: saved, email: "ana@example.test", name: "Ana", teamName: "Owls", memberCount: 3, eventDate: new Date(), isCaptain: true,
  });
  assert.match(email.text, /CinCin · Str\. Observatorului/);
  assert.match(email.html, /DISEARĂ LA CINCIN/);
});

test("website settings protect drafts and assets, link the venue to mail and reject conflicting saves", async t => {
  const password = "website-test-password";
  await storage.setAdminPasswordHash(await hashPassword(password));
  const app = express();
  setupSecurity(app);
  setupRequestBodyParsers(app);
  const server = createServer(app);
  await registerRoutes(server, app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  const route = base + "/admin/website";
  const headers = { "Content-Type": "application/json", "X-Admin-Password": password };
  const home = async () => (await (await fetch(base + "/schedule/current")).json()).website;
  const edit = async (command: object, status = 200) => {
    const response = await fetch(route, { method: "POST", headers, body: JSON.stringify(command) });
    assert.equal(response.status, status);
    return await response.json() as Library;
  };
  assert.equal((await fetch(route)).status, 401);
  assert.equal((await fetch(route, { method: "POST" })).status, 401);
  assert.equal((await home()).venue.short, "CinCin");
  await edit({ action: "delete", id: "cincin", revision: 0 }, 400);
  const value = { name: "Test Bistro", short: "Bistro", address: "Street 10, Cluj" };
  const venue = { label: "Test", section: "venue", value };
  const saved = await edit({ action: "save", preset: venue, revision: 0 });
  const id = saved.presets.at(-1)!.id;
  assert.ok(!JSON.stringify(await home()).includes("Test Bistro"));
  await edit({ action: "select", id, revision: 0 }, 400);
  await edit({ action: "select", id, revision: 1 });
  assert.deepEqual((await home()).venue, value);
  const preview = await (await fetch(base + "/admin/emails", { headers })).json();
  assert.match(preview.templates[0].payload.text, /Test Bistro · Street 10/);
  const registration = await storage.createRegistration({
    editionId: "s1-e1", eventDate: new Date(Date.now() + 86400000),
    teamName: "Owls", captainName: "Ana", email: "ana@example.test", memberCount: 3,
  });
  const service = new NotificationService(storage, async () => ({ success: true }), null);
  await service.queue(registration, "confirmation");
  assert.match((await service.listDeliveries())[0].payload.html, /Test Bistro · Street 10/);
  await edit({ action: "save", preset: { ...venue, id, value: { ...value, name: "Updated" } }, revision: 2 });
  assert.equal((await home()).venue.name, "Updated");
  const logo = { section: "logo", label: "Test", value: "https://example.com/image" };
  await edit({ action: "save", revision: 3, preset: logo }, 400);
  const png = await readFile("tests/fixtures/custom-event-partner.png");
  const result = await edit({ action: "save", revision: 3, preset: { ...logo, value: "data:image/png;base64," + png.toString("base64") } });
  const asset = result.presets.at(-1)!;
  assert.ok(!JSON.stringify(result).includes("base64"));
  const imageURL = new URL(String(asset.value), base);
  const response = await fetch(imageURL);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  await edit({ action: "delete", revision: 4, id: asset.id });
  assert.equal((await fetch(imageURL)).status, 404);
});
