import { z } from "zod";
import {
  award,
  cutoff,
  day,
  editions,
  identity,
  opens,
  positive,
  type Entry,
  type Pending,
  type Phase,
  type PublicStatus,
  type State,
  type Totals,
} from "../shared/christmas.js";
import { bucharestDateKey } from "../shared/event-time.js";

export class CampaignError extends Error {}
export function requireThat(
  ok: unknown,
  message = "Acțiune indisponibilă. Reîncarcă și verifică starea înscrierii.",
): asserts ok {
  if (!ok) throw new CampaignError(message);
}
export function phase(state: State, now: number): Phase {
  if (!state.enabled) return "disabled";
  if (now < opens && !state.paused) return "scheduled";
  if (now < cutoff) return state.paused ? "disabled" : "open";
  if (state.archived) return "archived";
  return state.final ? "final" : state.updated ? "provisional" : "closed";
}
export function totals(rows: Entry[]): Totals {
  const empty = () => ({ instagram: 0, tiktok: 0, facebook: 0, unknown: 0 });
  const result = { received: rows.length, valid: 0, platform: empty(), source: empty() };
  for (const r of rows)
    if (!r.excluded) {
      result.valid++;
      result.platform[r.platform]++;
      result.source[r.source]++;
    }
  return result;
}
export function earlier(a: Entry, b: Entry) {
  return a.at - b.at || Number(BigInt(a.id) - BigInt(b.id));
}
export function rank(rows: Entry[], reference: string) {
  const distance = (r: Entry) => {
    const d = BigInt(r.estimate) - BigInt(reference);
    return d < 0n ? -d : d;
  };
  return rows
    .filter((r) => !r.excluded && r.at >= opens && r.at < cutoff)
    .sort((a, b) => {
      const x = distance(a),
        y = distance(b);
      return x === y ? earlier(a, b) : x < y ? -1 : 1;
    });
}
export function project(s: State, now: number, reference: string, rows: Entry[], count?: number): PublicStatus {
  const status: PublicStatus = { phase: phase(s, now), now, incident: s.incident };
  if (status.phase === "open" && count !== undefined && count >= 25) status.count = count;
  if (!s.updated || now < cutoff || !s.enabled) return status;
  status.reference = reference;
  status.updated = s.updated;
  status.final = s.final;
  if (s.final && now >= s.final + 30 * day) return status;
  status.winners = rank(rows, reference)
    .slice(0, 5)
    .flatMap((r, i) => {
      const v = r.review;
      if (!v.published || v.appeal || (s.final && !v.verified)) return [];
      const full = s.final && v.verified && r.optIn && v.reconfirmed && !v.withdrawn;
      const masked = r.handle.length < 4 ? "***" : r.handle[0] + "***" + r.handle.at(-1);
      return [
        {
          place: i + 1,
          platform: r.platform,
          handle: full ? r.handle : masked,
          estimate: r.estimate,
          award,
          published: v.published,
          deadline: v.published + 2 * day,
        },
      ];
    });
  return status;
}

const id = z.string().regex(/^[1-9]\d{0,18}$/);
const reason = z.string().trim().min(3).max(400);
const actions = {
  revision: z.number().int().nonnegative(),
  action: z.enum([
    "enable",
    "pause",
    "resume",
    "exclude",
    "restore",
    "correct",
    "duplicate",
    "appeal",
    "resolve",
    "publish",
    "contact",
    "claim",
    "verify",
    "reconfirm",
    "withdraw",
    "reject",
    "final",
    "assign",
    "redeem",
    "expire",
    "removed",
    "archive",
    "cleanup",
  ]),
  id: id.optional(),
  other: id.optional(),
  reason: reason.optional(),
  handle: z.string().max(128).optional(),
  reference: positive.optional(),
  confirmed: z.literal(true).optional(),
  ids: z.array(id).max(5).optional(),
  initiated: z.number().int().positive().optional(),
  team: z.string().trim().min(1).max(100).optional(),
  transfer: z.boolean().optional(),
  edition: z.string().date().optional(),
  fallback: z.enum(["anulare", "indisponibilitate"]).optional(),
};
export const command = z.object(actions).strict();
type Command = z.infer<typeof command>;
function replyBy(now: number) {
  // Romanian non-working weekdays in the campaign's winter window.
  let left = 3;
  while (left) {
    now += day;
    const key = bucharestDateKey(new Date(now));
    if (
      ![0, 6].includes(new Date(key).getUTCDay()) &&
      !["12-25", "12-26", "01-01", "01-02", "01-06", "01-07", "01-24"].includes(key.slice(5))
    )
      left--;
  }
  return now;
}
function manageTicket(r: Pending, c: Command, now: number) {
  const t = r.ticket;
  requireThat(!r.appeal && !t?.redeemed && !t?.expired);
  const today = bucharestDateKey(new Date(now));
  if (c.action === "expire") {
    requireThat(c.reason && today > (t?.edition ?? editions[3]) && today > editions[3]);
    r.ticket = { ...(t ?? { edition: editions[3], team: "", transfer: false }), expired: now };
  } else if (c.action === "redeem") {
    requireThat(
      t && c.confirmed && t.edition === today && c.edition === today && c.team === t.team && c.handle === r.handle,
      "Verifică rezervarea, ediția de azi, echipa și identificatorul câștigătorului.",
    );
    t.redeemed = now;
  } else {
    requireThat(c.action === "assign" && c.team && c.edition && c.edition >= today && c.transfer !== undefined);
    requireThat(
      editions.includes(c.edition) || (c.fallback && c.reason && c.edition > editions[0]),
      "Documentează anularea sau lipsa locurilor.",
    );
    r.ticket = { team: c.team, edition: c.edition, transfer: c.transfer, fallback: c.fallback };
  }
}
export function moderate(s: State, rows: Entry[], pending: Pending[], ranked: Entry[], c: Command, now: number) {
  requireThat((s.revision ?? 0) === c.revision, "Datele s-au schimbat. Reîncarcă înainte de a continua.");
  const a = c.action;
  if (a !== "enable") requireThat(!c.reference);
  if (a === "enable") {
    requireThat(
      !s.enabled && now < opens && c.reference && c.confirmed,
      "Activarea cere confirmare, răspuns și o dată de început în viitor.",
    );
    s.enabled = true;
    return;
  }
  if (a === "cleanup") return;
  requireThat(s.enabled);
  if (a === "pause" || a === "resume") {
    requireThat(c.reason && now < cutoff && Boolean(s.paused) === (a === "resume"));
    s.paused = a === "pause";
    s.incident = c.reason;
    return;
  }
  if (a === "removed") {
    requireThat(s.removal || (s.final && now >= s.final + 30 * day && !s.removed));
    s.removal = false;
    if (s.final && now >= s.final + 30 * day) s.removed = now;
    return;
  }
  if (a === "archive") {
    requireThat(
      s.final &&
        !s.archived &&
        !pending.length &&
        !rows.some((r) => r.review.appeal) &&
        ranked.slice(0, 5).every((r) => r.review.ticket?.redeemed || r.review.ticket?.expired),
    );
    s.archived = now;
    return;
  }
  const outstanding = pending.find((p) => p.id === c.id);
  if (outstanding) {
    if (a === "resolve") {
      requireThat(outstanding.appeal && c.reason);
      delete outstanding.appeal;
      delete outstanding.replyBy;
      delete outstanding.estimate;
    } else {
      requireThat(outstanding.ticket);
      manageTicket(outstanding, c, now);
      if (outstanding.ticket.redeemed || outstanding.ticket.expired) delete outstanding.ticket;
    }
    return;
  }
  const top = ranked.slice(0, 5);
  if (a === "publish" || a === "final") {
    requireThat(
      now >= cutoff &&
        !s.final &&
        c.confirmed &&
        !rows.some((r) => r.review.appeal) &&
        JSON.stringify(top.map((r) => r.id)) === JSON.stringify(c.ids),
      "Verifică lista și soluționează contestațiile înainte de publicare.",
    );
    if (a === "publish") {
      requireThat(!s.updated || top.some((r) => !r.review.published));
      for (const r of top) r.review.published ??= now;
      s.updated = now;
    } else {
      requireThat(
        s.updated &&
          now >= Math.max(s.updated + 2 * day, s.holdUntil ?? 0) &&
          top.every((r) => r.review.published && r.review.verified),
        "Așteaptă expirarea termenelor și validează fiecare candidat.",
      );
      s.final = now;
    }
    return;
  }
  let r = rows.find((e) => e.id === c.id);
  requireThat(r);
  if (a === "withdraw") {
    requireThat(r.optIn && !r.review.withdrawn);
    if (s.final && r.review.reconfirmed) s.removal = true;
    r.review.withdrawn = now;
    return;
  }
  if (a === "appeal" || a === "resolve") {
    requireThat(c.reason && Boolean(r.review.appeal) === (a === "resolve"));
    if (a === "appeal") {
      r.review.appeal = now;
      r.review.replyBy = replyBy(now);
    } else {
      delete r.review.appeal;
      delete r.review.replyBy;
    }
    return;
  }
  if (a === "assign" || a === "redeem" || a === "expire") {
    requireThat(s.final && top.includes(r) && r.review.verified && !r.review.appeal && !s.archived);
    const item = { ...r, ...r.review };
    manageTicket(item, c, now);
    r.review.ticket = item.ticket;
    return;
  }
  requireThat(!s.final);
  if (a === "duplicate") {
    const other = rows.find((e) => e.id === c.other);
    requireThat(other && other !== r && !other.excluded && !r.excluded && c.reason);
    if (earlier(other, r) > 0) r = other;
  }
  const v = r.review;
  if (a === "correct") {
    requireThat(c.reason && c.handle && !r.excluded);
    const account = identity(r.platform, c.handle);
    requireThat(account, "Identificator invalid.");
    const old = r.handle;
    Object.assign(r, account);
    delete v.verified;
    delete v.reconfirmed;
    delete v.contacted;
    delete v.initiated;
    delete v.published;
    return old + " → " + r.handle;
  }
  if (["duplicate", "exclude", "reject", "restore"].includes(a)) {
    requireThat(c.reason && r.excluded === (a === "restore"));
    if (a === "reject") requireThat(v.published && !v.appeal);
    if (a === "exclude" && v.published)
      requireThat(false, "Folosește respingerea motivată pentru candidații publicați.");
    r.excluded = a !== "restore";
    if (s.updated) s.holdUntil = now + 2 * day;
    r.review = { withdrawn: v.withdrawn, appeal: v.appeal, replyBy: v.replyBy, rejected: r.excluded ? now : undefined };
    return a === "duplicate" ? "Pereche #" + c.other + ", exclus #" + r.id : undefined;
  }
  requireThat(v.published && top.includes(r) && !v.appeal && !r.excluded);
  if (a === "contact") v.contacted = now;
  if (a === "claim") {
    requireThat(
      c.initiated && c.initiated >= v.published && c.initiated <= Math.min(now, v.published + 2 * day) && !v.initiated,
      "Inițierea trebuie să fie în termenul de 48 de ore.",
    );
    v.initiated = c.initiated;
  }
  if (a === "verify") {
    requireThat(v.initiated && c.confirmed && !v.verified);
    v.verified = now;
  }
  if (a === "reconfirm") {
    requireThat(v.verified && r.optIn && !v.withdrawn && c.confirmed);
    v.reconfirmed = now;
  }
}
