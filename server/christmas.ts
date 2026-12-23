import type { Express, RequestHandler } from "express";
import type { Pool } from "pg";
import { pool } from "./db.js";
import { rateLimit } from "./security.js";
import { bucharestDateKey } from "../shared/event-time.js";
import { regulation } from "../shared/christmas-rules.js";
import {
  consent,
  cutoff,
  day,
  declaration,
  identity,
  submission,
  version,
  type Audit,
  type Dashboard,
  type Entry,
  type Pending,
  type PublicStatus,
  type State,
} from "../shared/christmas.js";
import { CampaignError, command, moderate, phase, project, rank, requireThat, totals } from "./christmas-review.js";

type Tx = { query: (sql: string, args?: unknown[]) => Promise<{ rows: any[] }> };
type Transaction = <T>(fn: (db: Tx) => Promise<T>) => Promise<T>;
function postgres(pool: Pool): Transaction {
  return async (fn) => {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const result = await fn(db);
      await db.query("COMMIT");
      return result;
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
  };
}
const snapshot = JSON.stringify({ regulation, declaration, consent });
type Gate = { state: State; reference_value: string | null; rules: string | null; version: string | null };
async function entries(db: Tx): Promise<Entry[]> {
  const { rows } = await db.query(`SELECT seq::text AS id, (extract(epoch from received_at)*1000)::float8 AS at,
    platform,handle,canonical,estimate,source,opt_in AS "optIn",excluded,review,rules_version AS version,
    notice_version AS notice,(extract(epoch from accepted_at)*1000)::float8 AS accepted,
    (extract(epoch from choice_at)*1000)::float8 AS chosen FROM christmas_entries ORDER BY received_at,seq`);
  return rows;
}
function asCsv(rows: Entry[]) {
  const cell = (value: unknown) => {
    const str = String(value ?? "");
    const safe = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/.test(str) ? "'" + str : str;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [
    [
      "Ordine",
      "UTC",
      "Platformă",
      "Cont",
      "Estimare",
      "Sursă",
      "Regulament",
      "Declarație UTC",
      "Informare",
      "Acord inițial",
      "Alegere UTC",
      "Retras UTC",
      "Exclus",
      "Validat",
      "Echipă",
      "Ediție",
      "Transfer",
      "Folosit UTC",
    ],
    ...rows.map((r) => {
      const v = r.review,
        t = v.ticket;
      const iso = (n?: number) => (n ? new Date(n).toISOString() : "");
      return [
        r.id,
        iso(r.at),
        r.platform,
        r.handle,
        r.estimate,
        r.source,
        r.version,
        iso(r.accepted),
        r.notice,
        r.optIn,
        iso(r.chosen),
        iso(v.withdrawn),
        r.excluded,
        iso(v.verified),
        t?.team,
        t?.edition,
        t?.transfer,
        iso(t?.redeemed),
      ];
    }),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}

// Start a day early so the daily job can meet the 90-day upper bound.
async function clean(db: Tx, s: State, rows: Entry[], now: number) {
  s.cleanup = now;
  if (!s.final || now < s.final + 89 * day) return;
  const today = bucharestDateKey(new Date(now));
  if (s.purged) {
    // Retained waivers cease to justify storage once their exceptional edition passes.
    await db.query(
      "UPDATE christmas_outstanding SET details=details-'ticket' WHERE details ? 'appeal' AND details->'ticket'->>'edition' < $1",
      [today],
    );
    await db.query(
      "DELETE FROM christmas_outstanding WHERE NOT (details ? 'appeal') AND details->'ticket'->>'edition' < $1",
      [today],
    );
    return;
  }
  s.totals = totals(rows);
  for (const r of rows) {
    const { appeal, replyBy, ticket } = r.review;
    const valid = ticket && !ticket.expired && !ticket.redeemed && ticket.edition >= today;
    if (!appeal && !valid) continue;
    const item: Pending = {
      id: r.id,
      platform: r.platform,
      handle: r.handle,
      appeal,
      replyBy,
      estimate: appeal ? r.estimate : undefined,
      ticket: valid ? { team: ticket.team, transfer: ticket.transfer, edition: ticket.edition } : undefined,
    };
    await db.query("INSERT INTO christmas_outstanding VALUES ($1,$2)", [r.id, JSON.stringify(item)]);
  }
  await db.query("DELETE FROM christmas_entries");
  await db.query("DELETE FROM christmas_audit");
  delete s.incident;
  s.purged = now;
}
export class Christmas {
  constructor(
    private transact: Transaction | null,
    private clock?: () => number,
  ) {}
  private async locked<T>(write: boolean, fn: (db: Tx, g: Gate, now: number) => Promise<T>) {
    const tx = this.transact;
    requireThat(tx, "Baza de date nu este conectată.");
    return tx(async (db) => {
      const g: Gate = (await db.query("SELECT * FROM christmas_campaign FOR " + (write ? "UPDATE" : "SHARE"))).rows[0];
      // clock_timestamp(), unlike now(), is sampled after any wait for the ordering lock.
      const now =
        this.clock?.() ??
        Number((await db.query("SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS ms")).rows[0].ms);
      return fn(db, g, now);
    });
  }
  async status(): Promise<PublicStatus> {
    if (!this.transact) return { phase: "disabled", now: Date.now() };
    return this.locked(false, async (db, g, now) => {
      const s = g.state;
      const count =
        phase(s, now) === "open"
          ? Number((await db.query("SELECT count(*) AS n FROM christmas_entries WHERE NOT excluded")).rows[0].n)
          : undefined;
      const show = s.updated && (!s.final || now < s.final + 30 * day);
      return project(s, now, g.reference_value ?? "", show ? await entries(db) : [], count);
    });
  }
  async submit(input: unknown) {
    const parsed = submission.safeParse(input);
    requireThat(parsed.success, "Verifică platforma, contul, estimarea și declarația.");
    const e = parsed.data;
    const { handle, canonical } = identity(e.platform, e.handle)!;
    return this.locked(true, async (db, g, now) => {
      requireThat(
        phase(g.state, now) === "open" && g.reference_value && g.rules === snapshot && g.version === e.version,
        "Înscrierile nu sunt disponibile. Reîncarcă pagina.",
      );
      const message =
        "Nu am putut confirma înscrierea. Dacă ai trimis deja sau contul este contestat, scrie la contact@transilvaniatrivia.ro.";
      const args = [e.receipt, e.platform, handle, canonical, e.estimate, e.source, e.optIn, version, now];
      const result = await db.query(
        `INSERT INTO christmas_entries(receipt,platform,handle,canonical,estimate,source,opt_in,
        rules_version,notice_version,received_at,accepted_at,choice_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,to_timestamp($9::float8/1000),to_timestamp($9::float8/1000),to_timestamp($9::float8/1000))
        ON CONFLICT DO NOTHING RETURNING seq`,
        args,
      );
      if (!result.rows.length) {
        const retry = await db.query(
          `SELECT 1 FROM christmas_entries WHERE receipt=$1 AND platform=$2 AND handle=$3 AND canonical=$4
          AND estimate=$5 AND source=$6 AND opt_in=$7 AND rules_version=$8 AND NOT excluded`,
          args.slice(0, 8),
        );
        requireThat(retry.rows.length, message);
      }
      return { accepted: true };
    });
  }
  async dashboard(): Promise<Dashboard> {
    if (!this.transact)
      return {
        db: false,
        frozen: false,
        phase: "disabled",
        state: {},
        now: Date.now(),
        totals: totals([]),
        entries: [],
        pending: [],
        ranking: [],
        audit: [],
        results: await this.status(),
      };
    return this.locked(false, async (db, g, now) => {
      const s = g.state,
        rows = await entries(db);
      const audit = (await db.query("SELECT event FROM christmas_audit ORDER BY id DESC")).rows.map((r) => r.event);
      const pending = (await db.query("SELECT details FROM christmas_outstanding")).rows.map((r) => r.details);
      const ranking = now >= cutoff && g.reference_value ? rank(rows, g.reference_value).map((r) => r.id) : [];
      return {
        db: true,
        frozen: !!g.reference_value,
        phase: phase(s, now),
        state: s,
        now,
        totals: s.totals ?? totals(rows),
        entries: rows,
        pending,
        ranking,
        audit,
        results: project(s, now, g.reference_value ?? "", rows),
      };
    });
  }
  async change(input: unknown, scheduled = false) {
    if (!this.transact && scheduled) return;
    const parsed = command.safeParse(input);
    requireThat(parsed.success, "Date invalide. Verifică toate câmpurile.");
    const c = parsed.data;
    return this.locked(true, async (db, g, now) => {
      const s = g.state;
      if (scheduled && (!s.enabled || !s.final || (s.cleanup && now - s.cleanup < 3600000))) return;
      const rows = await entries(db);
      const pending: Pending[] = (await db.query("SELECT details FROM christmas_outstanding")).rows.map(
        (r) => r.details,
      );
      const original = rows.map((r) => JSON.stringify(r));
      const ranked = now >= cutoff && g.reference_value ? rank(rows, g.reference_value) : [];
      const detail = scheduled ? undefined : moderate(s, rows, pending, ranked, c, now);
      if (c.action === "enable") {
        await db.query("UPDATE christmas_campaign SET reference_value=$1,rules=$2,version=$3", [
          c.reference,
          snapshot,
          version,
        ]);
      }
      for (const [i, r] of rows.entries()) {
        if (original[i] !== JSON.stringify(r))
          await db.query("UPDATE christmas_entries SET handle=$2,canonical=$3,excluded=$4,review=$5 WHERE seq=$1", [
            r.id,
            r.handle,
            r.canonical,
            r.excluded,
            JSON.stringify(r.review),
          ]);
      }
      for (const p of pending) {
        if (p.id !== c.id) continue;
        if (!p.appeal && !p.ticket) await db.query("DELETE FROM christmas_outstanding WHERE seq=$1", [p.id]);
        else await db.query("UPDATE christmas_outstanding SET details=$2 WHERE seq=$1", [p.id, JSON.stringify(p)]);
      }
      if (c.action === "cleanup" || (s.final && now >= s.final + 89 * day && !s.purged)) await clean(db, s, rows, now);
      if (!s.purged) {
        const event: Audit = {
          at: now,
          action: c.action,
          id: c.id,
          reason: c.reason,
          detail: detail ?? c.ids?.join(", ") ?? c.edition,
        };
        await db.query("INSERT INTO christmas_audit VALUES (DEFAULT,to_timestamp($1::float8/1000),$2)", [
          now,
          JSON.stringify(event),
        ]);
      }
      s.revision = (s.revision ?? 0) + 1;
      await db.query("UPDATE christmas_campaign SET state=$1", [JSON.stringify(s)]);
      return { ok: true };
    });
  }
  async cleanup() {
    return this.change({ action: "cleanup", revision: 0 }, true);
  }
}
export const christmas = new Christmas(pool ? postgres(pool) : null);

export function registerChristmas(app: Express, auth: RequestHandler, service = christmas) {
  const route =
    (fn: (input: unknown) => Promise<unknown>): RequestHandler =>
    async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      try {
        res.json(await fn(req.body));
      } catch (error) {
        if (error instanceof CampaignError) res.status(409).json({ message: error.message });
        else if ((error as { code?: string }).code === "23505")
          res.status(409).json({ message: "Acest cont are deja o înscriere activă." });
        else res.status(503).json({ message: "Serviciu temporar indisponibil. Reîncearcă." });
      }
    };
  app.get(
    "/api/christmas",
    route(() => service.status()),
  );
  app.post(
    "/api/christmas",
    rateLimit(180, 60000),
    route((input) => service.submit(input)),
  );
  app.get(
    "/api/admin/christmas",
    auth,
    route(() => service.dashboard()),
  );
  app.post(
    "/api/admin/christmas",
    auth,
    route((input) => service.change(input)),
  );
  app.get(
    "/api/admin/christmas/export",
    auth,
    route(async () => ({ csv: asCsv((await service.dashboard()).entries) })),
  );
}
