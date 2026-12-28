import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { drizzle } from "drizzle-orm/pglite";
import type { Pool } from "pg";
import { seedLogos } from "./logos.js";
import { DatabaseStorage } from "./storage.js";
import { NotificationService } from "./notifications.js";
import { removeBooking, releaseTable } from "./booking.js";
import { authorizeBooking } from "./booking-access.js";
import type { EmailPayload } from "./email.js";

test("disposable PostgreSQL upgrades preserve mail history, roll back releases and commit FIFO with redacted outbox", async t => {
  const pg = new PGlite({ extensions: { uuid_ossp } });
  t.after(() => pg.close());
  const sql = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
  await pg.exec(sql.split("-- Booking versions")[0]);
  await pg.exec(`INSERT INTO app_registrations(id,edition_id,team_name,captain_name,email,member_count,confirmation_queued,reminder_sent)
    VALUES ('legacy','past','Legacy','Test','legacy@example.test',3,true,true);
    INSERT INTO app_email_deliveries(id,registration_id,scope_key,kind,email,payload,event_date,sent_at)
    VALUES ('original','legacy','old','reminder','legacy@example.test','{}',now(),now())`);
  await pg.exec(sql);
  await pg.exec(sql);
  const source = new DatabaseStorage(drizzle(pg));
  await seedLogos(source);
  const settings = (await source.readHomeContent()).logos!;
  settings.windows[0].enabled = false;
  await source.writeContent("logos",settings);
  const restarted = new DatabaseStorage(drizzle(pg));
  await seedLogos(restarted);
  assert.deepEqual((await restarted.readHomeContent()).logos,settings);
  assert.equal((await source.getRegistration("legacy"))?.reminderSent, true);
  assert.equal((await pg.query("SELECT id FROM app_email_deliveries WHERE sent_at IS NOT NULL")).rows.length, 1);
  const pool = {
    query: async (sql: string, params: unknown[]) => {
      const result = await pg.query(sql, params);
      return { ...result, rowCount: result.rows.length };
    }
  } as Pool;
  const sent: EmailPayload[] = [];
  const sender = async (payload: EmailPayload) => { sent.push(payload); return { success: true } };
  const m = new NotificationService(source, sender, pool);
  const other = new NotificationService(source, sender, pool);
  const eventDate = new Date("2031-07-02T17:00:00Z");
  const editionId = "2031-s2-e4";
  await source.setEditionCapacityOverride(editionId, 1);
  const book = (name: string) => source.createRegistrationWithinCapacity({ editionId, eventDate, teamName: name, email: name + "@example.test", memberCount: 4, captainName: "Ana" }, 1);
  const first = await book("First"), second = await book("Second");
  assert.equal(second.status, "WAITLISTED");
  await Promise.all([m.deliver(), other.deliver()]);
  assert.equal(sent.length, 3);
  const link = sent.find(p => p.to === "first@example.test")!.text.split("/api/rezervare#")[1].split(/\s/)[0];
  assert.ok(await authorizeBooking(source, link, new Date()));
  await assert.rejects(source.withEditionMutation(editionId, async tx => {
    await releaseTable(tx, first);
    throw new Error("simulate rollback");
  }), /simulate rollback/);
  assert.equal((await source.getRegistration(second.id))?.status, "WAITLISTED");
  assert.ok(await authorizeBooking(source, link, new Date()));
  await removeBooking(source, first.id);
  assert.equal(await authorizeBooking(source, link, new Date()), undefined);
  assert.equal((await source.getRegistration(second.id))?.status, "CONFIRMED");
  await Promise.all([m.deliver(), other.deliver()]);
  assert.equal(sent.length, 6);
  assert.equal(sent.filter(p => p.subject.startsWith("Promovare automată")).length, 1);
  const history = await m.listDeliveries();
  assert.equal(history.length, 7);
  assert.ok(!JSON.stringify(history).includes("rezervare#"));
  assert.equal(history.filter(d => d.outcome === "accepted").length, 6);
  await m.queue((await source.getRegistration(second.id))!, "reminder", new Date("2031-07-02T10:00Z"));
  await m.deliver(undefined, new Date("2031-07-02T10:00Z"));
  assert.equal(sent.filter(p => p.subject.startsWith("Ne vedem")).length, 1);
});
