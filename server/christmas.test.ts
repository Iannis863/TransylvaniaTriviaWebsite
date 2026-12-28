import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import express from "express";
import { once } from "node:events";
import { Christmas, registerChristmas } from "./christmas.js";
import { rank } from "./christmas-review.js";
import { day, opens, cutoff, identity, version, retentionAt, type Entry } from "../shared/christmas.js";

async function seed(pg: PGlite, handles: string[]) {
  await pg.exec(`UPDATE christmas_campaign SET reference_value='1000', rules='fixture', version='v3', state='{"enabled":true}'`);
  for (const [i, handle] of handles.entries()) {
    const platform = i === 1 ? "facebook" : i === 2 ? "tiktok" : "instagram";
    await pg.query(`INSERT INTO christmas_entries(receipt, platform, handle, canonical, estimate, source,
      opt_in, rules_version, notice_version, received_at, accepted_at, choice_at)
      VALUES ($1,$2,$3,$3,$4,'tiktok',$5,$6,$6,to_timestamp($7),to_timestamp($7),to_timestamp($7))`,
      [randomUUID(), platform, handle, String(1000+i), !i, version, opens/1000+i]);
  }
}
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
  assert.equal((await status()).phase, "disabled");
  await assert.rejects(change("enable", {reference:"1000",confirmed:true}));
  await seed(pg, ["x","b","c","d","e","reserve","fake","sameperson"]);
  await assert.rejects(pg.exec("UPDATE christmas_campaign SET reference_value='99'"));
  await assert.rejects(pg.exec("UPDATE christmas_campaign SET rules='edited'"));
  await assert.rejects(pg.exec("UPDATE christmas_entries SET estimate='99'"));
  assert.equal((await status()).phase, "closed");
  now = cutoff;
  const [a, b, c, d, e, reserve, fake, duplicate] = (await panel()).entries;
  const reason = "Fixture reason";
  await change("duplicate", { id: duplicate.id, other: a.id, reason });
  await change("appeal", { id: fake.id, reason });
  await change("exclude", { id: fake.id, reason });
  await change("resolve", { id: fake.id, reason });
  await change("correct", { id: d.id, handle: "corrected", reason });
  const corrected = (await panel()).entries.find((r) => r.id === d.id)!;
  assert.equal(corrected.estimate, d.estimate);
  assert.equal(corrected.at, d.at);
  assert.equal((await panel()).totals.valid, 6);
  assert.equal((await panel()).totals.source.tiktok, 6);
  assert.equal((await panel()).totals.platform.tiktok, 1);
  assert.equal((await status()).phase, "closed");
  assert.equal((await status()).reference, undefined);
  assert.equal((await status()).winners, undefined);
  const ids = [a, b, c, d, e].map((r) => r.id);
  assert.deepEqual((await panel()).ranking.slice(0, 5), ids);
  await assert.rejects(change("publish", { ids }));
  await change("publish", { ids, confirmed: true });
  // Simulate the legacy state where only the audit record stored the published order.
  await pg.exec("UPDATE christmas_campaign SET state=state-'publishedIds'");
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
  const reserveDeadline = now + 2 * day;
  now = reserveDeadline + 1;
  await assert.rejects(change("claim", {id: reserve.id, initiated: now}));
  for (const id of ids) {
    await change("claim", { id, initiated: id === reserve.id ? reserveDeadline : cutoff + 15000 });
    await change("verify", { id, confirmed: true });
  }
  await assert.rejects(change("reconfirm", { id: b.id, confirmed: true }));
  await change("reconfirm", { id: a.id, confirmed: true });
  assert.equal((await status()).winners?.[0].handle, "***");
  await assert.rejects(change("final", { ids: [], confirmed: true }));
  await change("final", { ids, confirmed: true });
  const final = now;
  assert.equal((await status()).winners?.[0].handle, "x");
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
  now = retentionAt(final, 30) - 1;
  assert.equal((await status()).winners?.length, 5);
  now++;
  assert.equal((await status()).winners, undefined);
  assert.equal((await status()).retireResults, true);
  assert.equal((await status()).retireRules, false);
  await change("removed");
  for (const id of [d.id, reserve.id]) await change("expire", { id, reason });
  await change("appeal", { id: b.id, reason });
  assert.equal((await status()).retireResults, false);
  now = retentionAt(final, 90);
  await y.cleanup();
  const cleaned = await panel();
  assert.equal(cleaned.audit.length, 0);
  assert.equal(cleaned.entries.length, 0);
  assert.equal(cleaned.pending.length, 2);
  assert.equal(cleaned.totals.valid, 5);
  await change("resolve", { id: b.id, reason });
  await change("appeal", { id: c.id, reason });
  await assert.rejects(change("assign", { team, id: c.id, edition: "2027-04-20", transfer: false, fallback:"anulare", reason }));
  await change("resolve", { id: c.id, reason });
  now = Date.parse("2027-04-20T20:00:00+03:00");
  await change("redeem", { id: c.id, team, handle: c.handle, edition: "2027-04-20", confirmed: true });
  await assert.rejects(panel());
  await assert.rejects(x.change(redeem));
  assert.equal((await status()).retireRules, true);
  await x.cleanup();
  assert.equal((await pg.query("SELECT * FROM christmas_outstanding")).rows.length, 0);
});

test("HTTP retirement, protected reads, rollback, interim publication and clean redirects", async (t) => {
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
  await seed(pg, ["MockAccount"]);
  const payload = { receipt:randomUUID(), handle:"MockAccount", accepted:true, version, estimate:"42", platform:"instagram", optIn:false };
  for (now of [opens, cutoff-1, cutoff, cutoff+day]) {
    assert.equal((await call("christmas", payload)).status,410);
  }
  assert.equal((await call("admin/christmas")).status,401);
  assert.equal((await call("admin/christmas", {action:"publish"})).status,401);
  assert.equal((await call("admin/christmas", {action:"enable",revision:0},true)).status,409);
  assert.equal((await service.dashboard()).entries.length,1);
  fail = true;
  assert.equal((await call("admin/christmas", {action:"publish",confirmed:true,ids:["1"],revision:0},true)).status,503);
  fail = false;
  assert.equal((await service.status()).reference,undefined);
  const id = (await service.dashboard()).entries[0].id;
  await control("publish", { ids: [id], confirmed: true });
  const result = await (await call("christmas")).json();
  assert.equal(result.winners.length, 1);
  assert.equal(result.winners[0].handle, "M***t");
  const page = (suffix = "") => fetch("http://127.0.0.1:" + address.port + "/pariudecraciun" + suffix + "?src=tiktok", { redirect:"manual" });
  assert.doesNotMatch(await (await page()).text(), /MockAccount|<form/);
  const published = now;
  now += 100 * day;
  await service.cleanup();
  assert.equal((await service.dashboard()).entries.length, 1);
  assert.equal((await service.status()).phase, "provisional");
  await control("claim", { id, initiated: published });
  await control("verify", { id, confirmed: true });
  now += day * 2;
  await control("final", { ids: [id], confirmed: true });
  const final = now;
  now = retentionAt(final,30);
  const redirect = await page();
  assert.equal(redirect.status,302);
  assert.equal(redirect.headers.get("location"),"/");
  assert.equal((await page("/regulament")).status,200);
  await control("expire",{id,reason:"Fixture expired"});
  assert.equal((await page("/regulament")).status,302);
  now = retentionAt(final,89)-1;
  await service.cleanup();
  assert.equal((await service.dashboard()).entries.length,1);
  now = retentionAt(final,94);
  await service.cleanup();
  assert.equal((await service.dashboard()).pending.length, 0);
  assert.equal((await service.dashboard()).entries.length, 0);
});

test("individual January admissions survive restart, archive closes access and cleanup still runs", async t => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(await readFile(new URL("../migrations/0001_christmas_2026.sql", import.meta.url), "utf8"));
  await seed(pg, ["one", "two", "three", "four"]);
  let now = cutoff;
  const connect = () => new Christmas(fn => pg.transaction(tx => fn(tx)), () => now);
  const x = connect();
  const winners = (await x.dashboard()).entries;
  const ids = winners.map(w => w.id);
  let revision = 0;
  const change = (action: string, fields: object = {}) => connect().change({ action, revision: revision++, ...fields });
  await change("publish", {ids, confirmed: true});
  now += 2 * day;
  for (const id of ids) {
    await change("claim", {id, initiated: now});
    if (id === ids[0]) {
      const reason = "Fixture correction";
      await change("reject", {id, reason});
      await change("appeal", {id, reason});
      await change("restore", {id, reason});
      await change("resolve", {id, reason});
      const restored = (await x.dashboard()).entries[0].review;
      assert.equal(restored.initiated, now);
      assert.equal(restored.published, cutoff);
    }
    await change("verify", {id, confirmed: true});
  }
  now += 2 * day;
  await change("final", {ids, confirmed: true});
  const final = now;
  const team = "Test team";
  for (const [i, date] of ["05","12","19","26"].entries()) {
    const {id, handle} = winners[i];
    const edition = "2027-01-" + date;
    await change("assign", {id, team, edition, transfer: i === 1});
    now = Date.parse(edition + "T19:45:00+02:00");
    await change("redeem", {id, team, edition, handle, confirmed: true});
  }
  await change("archive");
  assert.equal((await x.status()).winners?.length, 4);
  now = retentionAt(final, 30);
  await change("removed");
  await assert.rejects(x.dashboard());
  assert.equal((await x.status()).retireRules, true);
  now = retentionAt(final, 89);
  await x.cleanup();
  for (const table of ["christmas_entries","christmas_audit","christmas_outstanding"]) {
    assert.equal((await pg.query("SELECT 1 FROM " + table)).rows.length, 0);
  }
});
