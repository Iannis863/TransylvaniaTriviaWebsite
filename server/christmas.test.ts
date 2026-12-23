import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import express from "express";
import { once } from "node:events";
import { Christmas, registerChristmas } from "./christmas.js";
import { rank } from "./christmas-review.js";
import { day, opens, cutoff, identity, version, submission, type Entry } from "../shared/christmas.js";

const sample = (handle: string, estimate = "900", platform = "instagram", optIn = false) => ({
  receipt: randomUUID(),
  platform,
  handle,
  estimate,
  optIn,
  accepted: true,
  version,
  source: "tiktok",
});
test("Christmas syntax, source separation and exact ordering", () => {
  for (const name of [
    "mail@host.test",
    "a b",
    "https://example.test",
    "@",
    "@@a",
    "...",
    "facebook.com/a",
    "www.example.com",
  ])
    assert.equal(identity("instagram", name), null);
  for (const value of ["", "-2", "0", "1e3", " 5", "+4", "5.0", "9".repeat(33)])
    assert.equal(submission.safeParse(sample("a", value)).success, false);
  assert.equal(submission.parse(sample("a", "0" + "1".repeat(31))).estimate, "1".repeat(31));
  assert.equal(submission.parse({ ...sample("a"), source: "other" }).source, "unknown");
  assert.deepEqual(identity("facebook", " @A.b "), { handle: "A.b", canonical: "ab" });
  assert.equal(identity("instagram", "a.b")?.canonical, "a.b");
  const rows = ["1000", "999", "1001", "1001", "1001", "1001", "999"].map(
    (estimate, i) => ({ estimate, at: opens + (i === 6 ? 0 : 1), id: String(i + 1) }) as Entry,
  );
  assert.deepEqual(
    rank(rows.reverse(), "1000").map((r) => r.id),
    ["1", "7", "2", "3", "4", "5", "6"],
  );
});

test("Christmas serialized PostgreSQL receipts, review, publication, fulfillment and retention", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const sql = await readFile(new URL("../migrations/0001_christmas_2026.sql", import.meta.url), "utf8");
  assert.ok((await readFile(new URL("../schema.sql", import.meta.url), "utf8")).endsWith(sql));
  await pg.exec(sql);
  await pg.exec(sql);
  let now = opens - 1000;
  const service = () =>
    new Christmas(
      (fn) => pg.transaction((tx) => fn(tx)),
      () => now,
    );
  const x = service(),
    y = service();
  const panel = () => x.dashboard();
  const status = () => x.status();
  const change = async (action: string, fields = {}) =>
    x.change({ revision: (await panel()).state.revision ?? 0, action, ...fields });
  const enable = () => change("enable", { reference: "1000", confirmed: true });
  const first = sample(" @X ", "01000", "instagram", true);
  assert.equal((await status()).phase, "disabled");
  await assert.rejects(x.submit(first));
  now = opens;
  await assert.rejects(enable());
  now -= 1000;
  await enable();
  assert.equal((await status()).phase, "scheduled");
  await assert.rejects(enable());
  await assert.rejects(pg.exec("UPDATE christmas_campaign SET reference_value='99'"));
  await assert.rejects(pg.exec("UPDATE christmas_campaign SET rules='edited'"));
  await assert.rejects(x.submit(first));
  now = opens;
  assert.equal((await status()).phase, "open");
  await assert.rejects(x.submit({ ...first, accepted: false }));
  await assert.rejects(x.submit({ ...first, clock: opens }));
  await assert.rejects(x.submit({ ...first, platform: "youtube" }));
  await Promise.all([x.submit(first), y.submit(first)]);
  await assert.rejects(x.submit({ ...first, estimate: "4" }));
  await assert.rejects(pg.exec("UPDATE christmas_entries SET estimate='99'"));
  assert.equal((await panel()).entries.length, 1);
  const race = await Promise.allSettled([
    x.submit(sample("A.B", "999", "facebook")),
    y.submit(sample("ab", "999", "facebook")),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  await x.submit(sample("x", "1001", "tiktok"));
  await x.submit(sample("p", "998"));
  await x.submit(sample("q", "1002"));
  await x.submit(sample("reserve", "1002"));
  await x.submit(sample("fake", "1000"));
  await x.submit(sample("sameperson", "1000", "tiktok"));
  const [a, b, c, d, e, reserve, fake, duplicate] = (await panel()).entries;
  const reason = "Fixture reason";
  await change("duplicate", { id: duplicate.id, other: a.id, reason });
  await change("appeal", { id: fake.id, reason });
  await change("exclude", { id: fake.id, reason });
  await x.submit(sample("fake", "7"));
  await change("resolve", { id: fake.id, reason });
  await change("correct", { id: d.id, handle: "corrected", reason });
  const corrected = (await panel()).entries.find((r) => r.id === d.id)!;
  assert.equal(corrected.estimate, d.estimate);
  assert.equal(corrected.at, d.at);
  assert.equal((await panel()).totals.valid, 7);
  for (let i = 0; i < 17; i++) await x.submit(sample("fixture" + i));
  assert.equal((await status()).count, undefined);
  await assert.rejects(change("pause"));
  await change("pause", { reason });
  await assert.rejects(x.submit(sample("paused")));
  await change("resume", { reason });
  now = cutoff - 1000;
  await x.submit(sample("last"));
  assert.equal((await status()).count, 25);
  assert.deepEqual((await panel()).ranking, []);
  assert.equal((await panel()).totals.source.tiktok, 25);
  assert.equal((await panel()).totals.platform.tiktok, 1);
  assert.equal((await status()).reference, undefined);
  now = cutoff;
  await assert.rejects(x.submit(sample("stale")));
  assert.equal((await status()).phase, "closed");
  assert.equal((await status()).reference, undefined);
  assert.equal((await status()).winners, undefined);
  const ids = [a, b, c, d, e].map((r) => r.id);
  assert.deepEqual((await panel()).ranking.slice(0, 5), ids);
  await assert.rejects(change("publish", { ids }));
  await change("publish", { ids, confirmed: true });
  const exposed = await status();
  assert.equal(exposed.reference, "1000");
  assert.equal(exposed.winners?.length, 5);
  assert.equal(exposed.winners?.[0].handle, "***");
  assert.equal(exposed.winners?.[1].handle, "***");
  assert.equal(exposed.winners?.[2].handle, "***");
  assert.ok(!JSON.stringify(exposed).includes("reserve"));
  await change("contact", { id: e.id });
  now += 2 * day + 1000;
  await assert.rejects(change("claim", { id: e.id, initiated: now }));
  await change("reject", { id: e.id, reason });
  assert.equal((await status()).winners?.length, 4);
  ids[4] = reserve.id;
  await change("appeal", { id: e.id, reason });
  await assert.rejects(change("publish", { ids, confirmed: true }));
  await change("resolve", { id: e.id, reason });
  await change("publish", { ids, confirmed: true });
  assert.equal((await status()).winners?.[4].deadline, now + 2 * day);
  assert.equal((await status()).winners?.[0].deadline, cutoff + 2 * day);
  for (const id of ids) {
    await change("claim", { id, initiated: id === reserve.id ? now : cutoff + 15000 });
    await change("verify", { id, confirmed: true });
  }
  await assert.rejects(change("reconfirm", { id: b.id, confirmed: true }));
  await change("reconfirm", { id: a.id, confirmed: true });
  assert.equal((await status()).winners?.[0].handle, "***");
  await assert.rejects(change("final", { ids, confirmed: true }));
  now += 2 * day;
  await change("final", { ids, confirmed: true });
  const final = now;
  assert.equal((await status()).winners?.[0].handle, "X");
  await change("withdraw", { id: a.id });
  assert.equal((await status()).winners?.[0].handle, "***");
  assert.equal((await panel()).state.removal, true);
  const team = "=Fake";
  const edition = "2027-01-05";
  for (const id of ids) await change("assign", { team, edition, transfer: id === a.id, id });
  await assert.rejects(change("assign", { team, edition: "2027-02-02", transfer: true, id: c.id }));
  await change("assign", { team, edition: "2027-04-20", transfer: true, id: c.id, fallback: "anulare", reason });
  await assert.rejects(change("archive"));
  now = Date.parse("2027-01-05T18:00:00+02:00");
  const redeem = {
    action: "redeem",
    id: a.id,
    handle: a.handle,
    team,
    edition,
    confirmed: true,
    revision: (await panel()).state.revision,
  };
  const both = await Promise.allSettled([x.change(redeem), y.change(redeem)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(change("redeem", { id: a.id, handle: a.handle, team, edition, confirmed: true }));
  assert.equal((await panel()).entries[0].review.ticket?.transfer, true);
  await change("redeem", { id: b.id, handle: b.handle, team, edition, confirmed: true });
  now = final + 30 * day;
  assert.equal((await status()).winners, undefined);
  await change("removed");
  for (const id of [d.id, reserve.id]) await change("expire", { id, reason });
  await change("appeal", { id: b.id, reason });
  now = final + 90 * day;
  await y.cleanup();
  const cleaned = await panel();
  assert.equal(cleaned.audit.length, 0);
  assert.equal(cleaned.entries.length, 0);
  assert.equal(cleaned.pending.length, 2);
  assert.equal(cleaned.totals.valid, 24);
  await change("resolve", { id: b.id, reason });
  now = Date.parse("2027-04-20T20:00:00+03:00");
  await change("redeem", { id: c.id, team, handle: c.handle, edition: "2027-04-20", confirmed: true });
  assert.equal((await panel()).pending.length, 0);
  await change("archive");
  assert.equal((await status()).phase, "archived");
});

test("Christmas HTTP release requires approval, exports stay private, failed transactions cannot confirm", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(await readFile(new URL("../migrations/0001_christmas_2026.sql", import.meta.url), "utf8"));
  let now = opens - 1000,
    fail = false;
  const service = new Christmas(
    (fn) =>
      pg.transaction(async (tx) => {
        const result = await fn(tx);
        if (fail) throw new Error("simulate transaction failure");
        return result;
      }),
    () => now,
  );
  const api = express();
  api.use(express.json());
  registerChristmas(
    api,
    (req, res, next) => {
      if (req.headers["x-admin-password"] === "fixture") next();
      else res.sendStatus(401);
    },
    service,
  );
  const server = api.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const call = (path: string, body?: unknown, admin = false) =>
    fetch("http://127.0.0.1:" + address.port + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(admin ? { "x-admin-password": "fixture" } : {}) },
      body: JSON.stringify(body),
    });
  const control = async (action: string, fields = {}) => {
    const revision = (await service.dashboard()).state.revision ?? 0;
    const result = await call("admin/christmas", { action, revision, ...fields }, true);
    assert.ok(result.ok, await result.text());
  };
  await control("enable", { reference: "883021", confirmed: true });
  now = opens;
  const payload = sample("MockAccount", "42");
  fail = true;
  assert.equal((await call("christmas", payload)).status, 503);
  fail = false;
  assert.equal((await service.dashboard()).entries.length, 0);
  assert.deepEqual(await (await call("christmas", payload)).json(), { accepted: true });
  assert.equal((await call("admin/christmas/export")).status, 401);
  assert.equal((await call("admin/christmas", { action: "publish" })).status, 401);
  now = cutoff;
  for (const path of ["christmas", "admin/christmas", "admin/christmas/export"]) {
    const res = await call(path, undefined, true);
    const body = await res.text();
    assert.doesNotMatch(body, /883021/);
    if (path === "christmas") assert.doesNotMatch(body, /MockAccount|estimate|ranking|receipt/);
  }
  const id = (await service.dashboard()).entries[0].id;
  await control("publish", { ids: [id], confirmed: true });
  const result = await (await call("christmas")).json();
  assert.equal(result.winners.length, 1);
  assert.equal(result.winners[0].handle, "M***t");
  await control("claim", { id, initiated: now });
  await control("verify", { id, confirmed: true });
  now += day * 2;
  await control("final", { ids: [id], confirmed: true });
  await control("assign", { team: "=SUM(1,2)", id, edition: "2027-01-05", transfer: true });
  const csv = (await (await call("admin/christmas/export", undefined, true)).json()).csv;
  assert.ok(csv.includes("'=SUM(1,2)"));
  assert.equal((await service.status()).winners?.[0].handle, "M***t");
  now += day * 90;
  await control("cleanup");
  assert.equal((await service.dashboard()).pending.length, 0);
  assert.equal((await service.dashboard()).entries.length, 0);
});
