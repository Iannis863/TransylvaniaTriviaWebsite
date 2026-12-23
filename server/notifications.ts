import { emailCopy } from "./email-copy.js";
import { activeGameWeek } from "./calendar.js";
import { randomUUID } from "node:crypto";
import { customEventIdFromRegistrationKey, customEventRegistrationKey } from "../shared/custom-events.js";
import type { Registration, User } from "../shared/schema.js";
import { gameTypes as GAME_TYPES } from "../shared/puzzle-week.js";
import { pool } from "./db.js";
import { storage, type IStorage } from "./storage.js";
import { buildEventEmail, buildWaitlistAlert, CONTACT_EMAIL, buildWelcomeEmail, buildGamesCompletedEmail, sendEmail, type EmailKind, type EmailResult } from "./email.js";

import { eventHour, eventInfo, reminderIsDue, reminderScope, stageBooking, bookingDetails, registrationEventDate, getRegistrationRecipients, type Delivery } from "./booking-mail.js";
import { managementUrl } from "./booking-access.js";

export const welcomeEmailScope = (userId: string) => `welcome:${userId}`;
export const gamesEmailScope = (teamId: string, weekId: string) => `games:${teamId}:${weekId}`;

export { registrationEventDate, getRegistrationRecipients } from "./booking-mail.js";
export class NotificationService {
  private deliveries = new Map<string, Delivery>();
  constructor(private source: IStorage = storage, private sender = sendEmail, private database = pool) { if (source.memoryMail) this.deliveries = source.memoryMail; }

  private async enqueue(delivery: Delivery) {
    if (this.database) {
      await this.database.query(`INSERT INTO app_email_deliveries (id, registration_id, scope_key, user_id, team_id, week_id, kind, email, payload, event_date)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (scope_key, kind, email) DO UPDATE
        SET event_date = EXCLUDED.event_date, payload = EXCLUDED.payload, cancelled_at = NULL
        WHERE EXCLUDED.kind IN ('waitlist-admin','games-completed') AND app_email_deliveries.sent_at IS NULL
          AND (app_email_deliveries.event_date <> EXCLUDED.event_date OR
            (EXCLUDED.kind = 'games-completed' AND app_email_deliveries.cancelled_at IS NOT NULL))`,
      [delivery.id, delivery.registrationId, delivery.scopeKey, delivery.userId, delivery.teamId, delivery.weekId, delivery.kind, delivery.email, delivery.payload, delivery.eventDate]);
    } else {
      const key = `${delivery.scopeKey}:${delivery.kind}:${delivery.email}`;
      const existing = this.deliveries.get(key);
      if (!existing) this.deliveries.set(key, delivery);
      else if (!existing.sentAt && ((delivery.kind === "waitlist-admin" && +existing.eventDate !== +delivery.eventDate) ||
        (delivery.kind === "games-completed" && (existing.cancelledAt || +existing.eventDate !== +delivery.eventDate)))) {
        Object.assign(existing, { eventDate: delivery.eventDate, payload: delivery.payload, cancelledAt: null });
      }
    }
  }

  async queueWelcome(user: User) {
    await this.enqueue({
      id: randomUUID(), registrationId: null, scopeKey: welcomeEmailScope(user.id), userId: user.id, teamId: null, weekId: null,
      kind: "welcome", email: user.email.trim().toLowerCase(),
      payload: buildWelcomeEmail({ ...user, copy: await emailCopy(this.source, "welcome", user.language, user), language: user.language === "en" ? "en" : "ro" }),
      eventDate: new Date(new Date(user.createdAt).getTime() + 7 * 86400000),
      sentAt: null, lockedUntil: null, cancelledAt: null, lastAttemptAt: null, lastError: null,
    });
    await this.source.markWelcomeQueued(user.id);
  }

  async queueGamesCompleted(teamId: string, weekId: string, now = new Date()) {
    const week = await activeGameWeek(this.source, now);
    if (weekId !== week.weekId || !week.edition) return;
    const progress = await this.source.getPuzzleProgress(teamId, weekId);
    if (!GAME_TYPES.every(type => progress.some(item => item.gameType === type && item.isSolved))) return;
    const team = await this.source.getTeam(teamId);
    if (!team) return;
    const members = await this.source.getTeamMembers(teamId);
    const solvers = await Promise.all(GAME_TYPES.map(async type => {
      const id = progress.find(row => row.gameType === type && row.isSolved)?.solvedByUserId;
      const name = id ? (await this.source.getUser(id))?.name.trim() : "";
      return name && !/@|(?:\d[\s()+.-]*){7}/.test(name) ? name : "";
    }));
    const scope = gamesEmailScope(teamId, weekId);
    // Keep the existing unique delivery key, also deduplicate users who edited their email.
    const sent = this.database
      ? (await this.database.query<{ userId: string }>(
        "SELECT user_id AS \"userId\" FROM app_email_deliveries WHERE scope_key = $1 AND kind = 'games-completed' AND sent_at IS NOT NULL", [scope]
      )).rows
      : Array.from(this.deliveries.values()).filter(item => item.scopeKey === scope && item.sentAt);
    const notified = new Set(sent.map(item => item.userId));
    for (const member of members) {
      if (notified.has(member.id)) continue;
      const email = member.email.trim().toLowerCase();
      await this.enqueue({
        id: randomUUID(), registrationId: null, scopeKey: scope, userId: member.id, teamId, weekId,
        kind: "games-completed", email,
        payload: buildGamesCompletedEmail({ solvers, copy: await emailCopy(this.source, "games-completed", member.language, { name: member.name, teamName: team.name }), email, name: member.name, teamName: team.name, language: member.language === "en" ? "en" : "ro" }),
        eventDate: week.nextResetAt,
        sentAt: null, lockedUntil: null, cancelledAt: null, lastAttemptAt: null, lastError: null,
      });
    }
  }

  // Recover notifications if a request ended after saving the account or final solve.
  async queuePendingAccountEmails(now = new Date()) {
    for (const user of await this.source.getUsersPendingWelcome()) await this.queueWelcome(user);
    const { edition, weekId } = await activeGameWeek(this.source, now);
    if (!edition) return;
    const teams = new Set((await this.source.getSolvedGames(weekId)).map(row => row.teamId));
    for (const teamId of teams) await this.queueGamesCompleted(teamId, weekId, now);
  }

  async queue(r: Registration, kind: EmailKind, now = new Date()) {
    if ((kind === "waitlist") !== (r.status === "WAITLISTED")) return;
    if (kind === "confirmation" && r.confirmationQueued) return;
    await stageBooking(this.source, r, kind, {}, now);
  }

  async refreshCustomEvent(id: string) {
    await this.deliver("edition:" + customEventRegistrationKey(id));
  }

  private async alreadyCovered(item: Delivery, date: Date) {
    const noon = eventHour(date, 12);
    if (this.database) {
      const covered = await this.database.query(`SELECT 1 FROM app_email_deliveries
        WHERE registration_id=$1 AND lower(email)=$2 AND cancelled_at IS NULL AND event_date=$3
          AND ((kind IN ('confirmation','promotion') AND (sent_at IS NULL OR sent_at >= $4))
            OR (kind='reminder' AND sent_at IS NOT NULL AND scope_key=registration_id)) LIMIT 1`,
        [item.registrationId, item.email, date, noon]);
      return !!covered.rowCount;
    }
    return [...this.deliveries.values()].some(d => d.registrationId === item.registrationId && d.email === item.email &&
      !d.cancelledAt && +d.eventDate === +date && ((["confirmation", "promotion"].includes(d.kind) && (!d.sentAt || d.sentAt >= noon)) ||
        (d.kind === "reminder" && !!d.sentAt && d.scopeKey === d.registrationId)));
  }

  // Scope immediate work to this change. Cron recovers unfinished deliveries.
  async flush(editionId?: string) {
    try { return await this.deliver(editionId ? "edition:" + editionId : "changes", new Date(), Date.now() + 45000); }
    catch { console.warn("[Email] Committed changes pending retry."); }
  }


  async deliver(scopeKey?: string, now = new Date(), deadline = Date.now() + 240000): Promise<{ sent: number; failed: number }> {
    const start = Date.now();
    let pending: Delivery[];
    if (this.database) {
      // A lease prevents concurrent cron workers from sending the same recipient at once.
      const result = await this.database.query(`UPDATE app_email_deliveries SET locked_until = $1::timestamptz + interval '5 minutes'
        WHERE id IN (SELECT id FROM app_email_deliveries WHERE sent_at IS NULL AND cancelled_at IS NULL AND event_date > $1
          AND (locked_until IS NULL OR locked_until <= $1) AND ($2::text IS NULL OR COALESCE(scope_key, registration_id) = $2 OR registration_id = $2
            OR 'edition:' || (context->>'editionId') = $2 OR ($2='changes' AND context IS NOT NULL AND kind NOT IN ('confirmation','waitlist','reminder')))
          ORDER BY (kind='reminder') DESC, last_attempt_at NULLS FIRST, event_date LIMIT 300 FOR UPDATE SKIP LOCKED)
        RETURNING id, registration_id AS "registrationId", scope_key AS "scopeKey", user_id AS "userId", team_id AS "teamId", week_id AS "weekId", kind, email, payload, context, attempts, outcome, attempt_started_at AS "attemptStartedAt", event_date AS "eventDate"`, [now, scopeKey || null]);
      pending = result.rows;
    } else {
      pending = Array.from(this.deliveries.values()).filter(item => !item.sentAt && !item.cancelledAt && item.eventDate > now && (!item.lockedUntil || item.lockedUntil <= now) && (!scopeKey || item.scopeKey === scopeKey || item.registrationId === scopeKey ||
        scopeKey === "edition:" + item.context?.editionId || (scopeKey === "changes" && item.context && !["confirmation", "waitlist", "reminder"].includes(item.kind)))).slice(0, 300);
      for (const item of pending) item.lockedUntil = new Date(now.getTime() + 5 * 60000);
    }
    const result = { sent: 0, failed: 0 };
    for (const item of pending) {
      // Stop an ambiguous retry before the provider's 24-hour idempotency window expires.
      if (item.outcome === "unknown" && item.attemptStartedAt && +now - +item.attemptStartedAt >= 23 * 3600000) {
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET locked_until=event_date WHERE id=$1", [item.id]);
        else item.lockedUntil = item.eventDate;
        continue;
      }
      const registration = item.registrationId ? await this.source.getRegistration(item.registrationId) : undefined;
      const eventId = registration ? customEventIdFromRegistrationKey(registration.editionId) : null;
      const customEvent = eventId ? await this.source.getCustomEvent(eventId) : undefined;
      const instant = new Date(+now + Date.now() - start);
      if (item.kind === "reminder" && instant < eventHour(item.eventDate, 12)) {
        // Old special-event jobs may have been enqueued the day before.
        const eligibleAt = eventHour(item.eventDate, 12);
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET locked_until=$2 WHERE id=$1", [item.id, eligibleAt]);
        else item.lockedUntil = eligibleAt;
        continue;
      }
      if (customEvent && !customEvent.isPublished) {
        // Unpublishing pauses delivery without losing notifications if republished.
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET locked_until = NULL WHERE id = $1", [item.id]);
        else item.lockedUntil = null;
        continue;
      }
      if (!await this.deliveryIsRelevant(item, instant)) {
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET cancelled_at = $2, locked_until = NULL, last_error = 'Recipient or notification status changed' WHERE id = $1", [item.id, now]);
        else { item.cancelledAt = now; item.lockedUntil = null; item.lastError = "Recipient or notification status changed"; }
        continue;
      }
      if (registration && item.kind.endsWith("-admin")) {
        const copy = await emailCopy(this.source, item.kind, "ro", { teamName: registration.teamName });
        item.payload = buildWaitlistAlert(registration.teamName, registration.memberCount, item.eventDate, customEvent?.name ?? registration.editionId, item.context?.promotion, copy);
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET payload=$2 WHERE id=$1", [item.id, item.payload]);
      }
      let outgoing = item.payload;
      if (registration && !item.kind.endsWith("-admin")) {
        const recipient = (await getRegistrationRecipients(registration, this.source)).find(p => p.email === item.email);
        if (!recipient) continue;
        const kind = item.kind as EmailKind;
        const link = recipient.isCaptain ? await managementUrl(this.source, registration, item.email, instant) : undefined;
        const details = await bookingDetails(this.source, registration, kind, recipient, item.context ?? {}, instant);
        item.payload = buildEventEmail(kind, details);
        outgoing = link ? buildEventEmail(kind, { ...details, manageUrl: link }) : item.payload;
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET payload=$2 WHERE id=$1", [item.id, item.payload]);
      }
      if (Date.now() + 16000 >= deadline) {
        // Leave enough time to persist results and release unsent recipients for the next run.
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET locked_until = NULL WHERE id = $1", [item.id]);
        else item.lockedUntil = null;
        continue;
      }
      // An interrupted request is unknown, never evidence of acceptance.
      if (this.database) {
        const claim = await this.database.query(`UPDATE app_email_deliveries SET attempts=attempts+1,
          attempt_started_at=COALESCE(attempt_started_at,$2),outcome='unknown'
          WHERE id=$1 AND sent_at IS NULL AND cancelled_at IS NULL RETURNING id`, [item.id, instant]);
        if (!claim.rowCount) continue;
      } else {
        if (item.cancelledAt) continue;
        item.attempts = (item.attempts ?? 0) + 1;
        item.attemptStartedAt ??= instant;
        item.outcome = "unknown";
      }
      let outcome: EmailResult;
      try { outcome = await this.sender(outgoing, item.id); }
      catch { outcome = { success: false }; }
      if (outcome.success) result.sent++; else result.failed++;
      const status = outcome.success ? "accepted" : outcome.skipped ? "unconfigured" : outcome.error ? "failed" : "unknown";
      const error = outcome.success ? null : outcome.skipped ? "RESEND_API_KEY missing" : outcome.error?.match(/^Resend HTTP \d{3}$/)?.[0] ?? "Rezultat necunoscut";
      const attempt = new Date(+now + Date.now() - start);
      const retry = outcome.success ? null : new Date(+now + 60000);
      if (this.database) {
        await this.database.query("UPDATE app_email_deliveries SET sent_at=$2,locked_until=$3,last_attempt_at=$4,last_error=$5,outcome=$6 WHERE id=$1",
          [item.id, outcome.success ? attempt : null, retry, attempt, error, status]);
      } else {
        Object.assign(item, { sentAt: outcome.success ? attempt : null, lockedUntil: retry, lastAttemptAt: attempt, lastError: error, outcome: status });
      }
      // Resend's default account rate limit is low; keep recipient sends sequential.
      if (process.env.NODE_ENV !== "test" && !outcome.skipped) await new Promise(resolve => setTimeout(resolve, 600));
    }
    return result;
  }
  private async deliveryIsRelevant(item: Delivery, now: Date): Promise<boolean> {
    if (item.eventDate <= now) return false;
    if (["cancelled", "withdrawn", "event-cancelled"].includes(item.kind)) return true;
    if (item.registrationId) {
      const r = await this.source.getRegistration(item.registrationId);
      if (!r) return false;
      const { active, date, event } = await eventInfo(this.source, r);
      if (!active || !date || +date !== +item.eventDate || date <= now) return false;
      if (item.context?.revision !== undefined && item.context.revision !== r.scheduleRevision) return false;
      if (["confirmation", "promotion", "reminder", "promotion-admin"].includes(item.kind) && r.status !== "CONFIRMED") return false;
      if (["waitlist", "waitlist-admin"].includes(item.kind) && r.status !== "WAITLISTED") return false;
      if (item.kind.endsWith("-admin")) return item.email === CONTACT_EMAIL;
      if (item.kind === "reminder" && (!reminderIsDue(r, now) || item.scopeKey !== reminderScope(r, date, event?.notificationRevision) || await this.alreadyCovered(item, date))) return false;
      return (await getRegistrationRecipients(r, this.source)).some(p => p.email === item.email && (item.kind !== "owner" || p.isCaptain));
    }
    const user = item.userId ? await this.source.getUser(item.userId) : undefined;
    if (!user || user.email.trim().toLowerCase() !== item.email) return false;
    if (item.kind === "welcome") return true;
    const week = await activeGameWeek(this.source, now);
    if (!item.teamId || user.teamId !== item.teamId || item.weekId !== week.weekId) return false;
    if (!week.edition || !await this.source.getTeam(item.teamId)) return false;
    const progress = await this.source.getPuzzleProgress(item.teamId, item.weekId);
    return GAME_TYPES.every(type => progress.some(game => game.gameType === type && game.isSolved));
  }
  async listDeliveries() {
    if (this.database) {
      const result = await this.database.query(`SELECT id, registration_id AS "registrationId", scope_key AS "scopeKey", user_id AS "userId", team_id AS "teamId", week_id AS "weekId", kind, email, payload, context, attempts, outcome, locked_until AS "lockedUntil",
        event_date AS "eventDate", sent_at AS "sentAt", cancelled_at AS "cancelledAt", last_attempt_at AS "lastAttemptAt", last_error AS "lastError"
        FROM app_email_deliveries ORDER BY COALESCE(last_attempt_at, event_date) DESC, id LIMIT 200`);
      return result.rows;
    }
    return Array.from(this.deliveries.values()).reverse().slice(0, 200);
  }
  async reminderComplete(registrationId: string): Promise<boolean> {
    const registration = await this.source.getRegistration(registrationId);
    const eventId = registration ? customEventIdFromRegistrationKey(registration.editionId) : null;
    const event = eventId ? await this.source.getCustomEvent(eventId) : undefined;
    const date = registration && registrationEventDate(registration);
    const scope = registration && date && reminderScope(registration, date, event?.notificationRevision);
    if (this.database) {
      const result = await this.database.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE sent_at IS NULL AND cancelled_at IS NULL)::int AS pending FROM app_email_deliveries WHERE registration_id = $1 AND kind = 'reminder' AND ($2::text IS NULL OR scope_key = $2)", [registrationId, scope ?? null]);
      return result.rows[0].total > 0 && result.rows[0].pending === 0;
    }
    const entries = Array.from(this.deliveries.values()).filter(item => item.registrationId === registrationId && item.kind === "reminder" && (!scope || item.scopeKey === scope));
    return entries.length > 0 && entries.every(item => item.sentAt || item.cancelledAt);
  }
}
export const notifications = new NotificationService();
