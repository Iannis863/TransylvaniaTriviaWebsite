import { publishedSite } from "./website.js";
import { emailCopy } from "./email-copy.js";
import { activeGameWeek } from "./calendar.js";
import { randomUUID } from "node:crypto";
import { customEventIdFromRegistrationKey, customEventRegistrationKey } from "../shared/custom-events.js";
import type { Registration, User } from "../shared/schema.js";
import { getFullSchedule, getEditionDateTime } from "../shared/schedule.js";
import { bucharestParts } from "../shared/event-time.js";
import { gameTypes as GAME_TYPES } from "../shared/puzzle-week.js";
import { pool } from "./db.js";
import { storage, type IStorage } from "./storage.js";
import { buildWaitlistAlert, CONTACT_EMAIL, buildEventEmail, buildWelcomeEmail, buildGamesCompletedEmail, sendEmail, type EmailKind, type EmailPayload, type EmailResult } from "./email.js";

export const welcomeEmailScope = (userId: string) => `welcome:${userId}`;
export const gamesEmailScope = (teamId: string, weekId: string) => `games:${teamId}:${weekId}`;

export interface Recipient { email: string; name: string; isCaptain: boolean; }
export async function getRegistrationRecipients(registration: Registration, source: IStorage = storage): Promise<Recipient[]> {
  const recipients = new Map<string, Recipient>();
  const add = (email: string, name: string, isCaptain: boolean) => {
    const key = email.trim().toLowerCase();
    if (key && !recipients.has(key)) recipients.set(key, { email: key, name, isCaptain });
  };
  const team = registration.teamId ? await source.getTeam(registration.teamId) : undefined;
  if (team) {
    // The team's current leader is authoritative, including after leadership transfers.
    const [leader, members] = await Promise.all([source.getUser(team.leaderId), source.getTeamMembers(team.id)]);
    if (leader) add(leader.email, leader.name, true);
    for (const member of members) add(member.email, member.name, member.id === team.leaderId);
    if (!leader) add(registration.email, registration.captainName, true);
  } else {
    add(registration.email, registration.captainName, true);
  }
  return Array.from(recipients.values());
}

export function registrationEventDate(registration: Registration): Date | undefined {
  if (registration.eventDate) return new Date(registration.eventDate);
  // Legacy rows predate event_date. Resolve their edition from the signup season, never the next Tuesday.
  const registeredAt = new Date(registration.registeredAt);
  const year = bucharestParts(registeredAt).year;
  const schedule = getFullSchedule(year, registeredAt);
  const edition = schedule.find(item => item.id === registration.editionId || item.id.replace(/^\d{4}-/, "") === registration.editionId);
  if (!edition) return undefined;
  const eventDate = getEditionDateTime(edition);
  if (eventDate.getTime() + 4 * 3600000 < registeredAt.getTime()) {
    return getEditionDateTime({ ...edition, year: edition.year! + 1 });
  }
  return eventDate;
}
interface Delivery {
  id: string; registrationId: string | null; scopeKey: string;
  userId: string | null; teamId: string | null; weekId: string | null;
  kind: EmailKind | "waitlist-admin" | "welcome" | "games-completed"; email: string; payload: EmailPayload;
  eventDate: Date; sentAt: Date | null; lockedUntil: Date | null;
  cancelledAt: Date | null; lastAttemptAt: Date | null; lastError: string | null;
}
export class NotificationService {
  private deliveries = new Map<string, Delivery>();
  constructor(private source: IStorage = storage, private sender = sendEmail, private database = pool) {}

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
        payload: buildGamesCompletedEmail({ copy: await emailCopy(this.source, "games-completed", member.language, { name: member.name, teamName: team.name }), email, name: member.name, teamName: team.name, language: member.language === "en" ? "en" : "ro" }),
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
    for (const team of await this.source.getAllTeams()) await this.queueGamesCompleted(team.id, weekId, now);
  }

  async queue(registration: Registration, kind: EmailKind) {
    if ((kind === "waitlist") !== (registration.status === "WAITLISTED")) return;
    const eventId = customEventIdFromRegistrationKey(registration.editionId);
    const customEvent = eventId ? await this.source.getCustomEvent(eventId) : undefined;
    if (eventId && !customEvent) return;
    // A concurrent event edit can make the request's saved registration snapshot stale.
    const eventDate = customEvent?.eventDate ?? registrationEventDate(registration);
    if (!eventDate) throw new Error(`Unknown edition for registration ${registration.id}`);
    const venue = customEvent ? undefined : (await publishedSite(this.source)).venue;
    const recipients = await getRegistrationRecipients(registration, this.source);
    for (const recipient of recipients) {
      const delivery: Delivery = {
        id: randomUUID(), registrationId: registration.id, scopeKey: customEvent ? `${registration.id}:revision:${customEvent.notificationRevision}` : `${registration.id}:date:${eventDate.toISOString()}`, userId: null, teamId: null, weekId: null, kind, email: recipient.email,
        payload: buildEventEmail(kind, { ...recipient, venue, copy: await emailCopy(this.source, kind, registration.language, { ...recipient, teamName: registration.teamName }), language: registration.language ?? "ro", teamName: registration.teamName, memberCount: registration.memberCount, eventDate, customEvent }),
        eventDate, sentAt: null, lockedUntil: null, cancelledAt: null, lastAttemptAt: null, lastError: null,
      };
      await this.enqueue(delivery);
    }
    // One organizer alert per signup, even across retries, members and event revisions.
    if (kind === "waitlist") {
      const payload = buildWaitlistAlert(registration.teamName, registration.memberCount, eventDate, customEvent?.name ?? registration.editionId);
      await this.enqueue({
        id: randomUUID(), registrationId: registration.id, scopeKey: registration.id,
        userId: null, teamId: null, weekId: null, kind: "waitlist-admin", email: payload.to, payload,
        eventDate, sentAt: null, lockedUntil: null, cancelledAt: null, lastAttemptAt: null, lastError: null,
      });
    }
  }

  // Keep durable, unsent snapshots in sync when the owner changes the event.
  async refreshCustomEvent(eventId: string) {
    const event = await this.source.getCustomEvent(eventId);
    if (!event) return;
    for (const registration of await this.source.getRegistrations(customEventRegistrationKey(eventId))) {
      const eventDate = registrationEventDate(registration)!;
      const currentScope = `${registration.id}:revision:${event.notificationRevision}`;
      if (this.database) {
        await this.database.query("UPDATE app_email_deliveries SET cancelled_at = now(), locked_until = NULL, last_error = 'Event rescheduled' WHERE registration_id = $1 AND sent_at IS NULL AND cancelled_at IS NULL AND scope_key <> $2 AND kind <> 'waitlist-admin'", [registration.id, currentScope]);
      } else {
        for (const delivery of Array.from(this.deliveries.values())) {
          if (delivery.registrationId === registration.id && !delivery.sentAt && !delivery.cancelledAt && delivery.scopeKey !== currentScope && delivery.kind !== "waitlist-admin") {
            delivery.cancelledAt = new Date(); delivery.lockedUntil = null; delivery.lastError = "Event rescheduled";
          }
        }
      }
      if (eventDate > new Date() && (registration.status === "WAITLISTED" ? !registration.waitlistQueued : !registration.confirmationQueued)) {
        await this.queue(registration, registration.status === "WAITLISTED" ? "waitlist" : "confirmation");
        if (registration.status === "WAITLISTED") await this.source.markWaitlistQueued(registration.id);
        else await this.source.markConfirmationQueued(registration.id);
      }
    }
  }

  async deliver(scopeKey?: string, now = new Date(), deadline = Date.now() + 240000): Promise<{ sent: number; failed: number }> {
    const start = Date.now();
    let pending: Delivery[];
    if (this.database) {
      // A lease prevents concurrent cron workers from sending the same recipient at once.
      const result = await this.database.query(`UPDATE app_email_deliveries SET locked_until = $1::timestamptz + interval '5 minutes'
        WHERE id IN (SELECT id FROM app_email_deliveries WHERE sent_at IS NULL AND cancelled_at IS NULL AND event_date > $1
          AND (locked_until IS NULL OR locked_until <= $1) AND ($2::text IS NULL OR COALESCE(scope_key, registration_id) = $2 OR registration_id = $2)
          ORDER BY event_date LIMIT 100 FOR UPDATE SKIP LOCKED)
        RETURNING id, registration_id AS "registrationId", scope_key AS "scopeKey", user_id AS "userId", team_id AS "teamId", week_id AS "weekId", kind, email, payload, event_date AS "eventDate"`, [now, scopeKey || null]);
      pending = result.rows;
    } else {
      pending = Array.from(this.deliveries.values()).filter(item => !item.sentAt && !item.cancelledAt && item.eventDate > now && (!item.lockedUntil || item.lockedUntil <= now) && (!scopeKey || item.scopeKey === scopeKey || item.registrationId === scopeKey)).slice(0, 100);
      for (const item of pending) item.lockedUntil = new Date(now.getTime() + 5 * 60000);
    }
    const result = { sent: 0, failed: 0 };
    for (const item of pending) {
      const registration = item.registrationId ? await this.source.getRegistration(item.registrationId) : undefined;
      const eventId = registration ? customEventIdFromRegistrationKey(registration.editionId) : null;
      const customEvent = eventId ? await this.source.getCustomEvent(eventId) : undefined;
      if (customEvent && !customEvent.isPublished) {
        // Unpublishing pauses delivery without losing notifications if republished.
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET locked_until = NULL WHERE id = $1", [item.id]);
        else item.lockedUntil = null;
        continue;
      }
      if (!await this.deliveryIsRelevant(item, new Date(+now + Date.now() - start))) {
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET cancelled_at = $2, locked_until = NULL, last_error = 'Recipient or notification status changed' WHERE id = $1", [item.id, now]);
        else { item.cancelledAt = now; item.lockedUntil = null; item.lastError = "Recipient or notification status changed"; }
        continue;
      }
      if (registration && customEvent && item.kind !== "waitlist-admin") {
        const recipient = (await getRegistrationRecipients(registration, this.source)).find(value => value.email === item.email)!;
        item.payload = buildEventEmail(item.kind as EmailKind, { ...recipient, copy: await emailCopy(this.source, item.kind, registration.language, { ...recipient, teamName: registration.teamName }), teamName: registration.teamName, memberCount: registration.memberCount, language: registration.language, eventDate: customEvent.eventDate, customEvent });
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET payload = $2 WHERE id = $1", [item.id, item.payload]);
      }
      if (Date.now() + 16000 >= deadline) {
        // Leave enough time to persist results and release unsent recipients for the next run.
        if (this.database) await this.database.query("UPDATE app_email_deliveries SET locked_until = NULL WHERE id = $1", [item.id]);
        else item.lockedUntil = null;
        continue;
      }
      let outcome: EmailResult;
      try { outcome = await this.sender(item.payload, item.id); }
      catch { outcome = { success: false }; }
      if (outcome.success) result.sent++; else result.failed++;
      if (this.database) {
        await this.database.query("UPDATE app_email_deliveries SET sent_at = $2, locked_until = $3, last_attempt_at = $4, last_error = $5 WHERE id = $1", [item.id, outcome.success ? now : null, outcome.success ? null : new Date(now.getTime() + 60000), now, outcome.success ? null : outcome.skipped ? "RESEND_API_KEY missing" : outcome.error ?? "Email provider request failed"]);
      } else {
        item.sentAt = outcome.success ? now : null; item.lockedUntil = outcome.success ? null : new Date(now.getTime() + 60000);
        item.lastAttemptAt = now; item.lastError = outcome.success ? null : outcome.skipped ? "RESEND_API_KEY missing" : outcome.error ?? "Email provider request failed";
      }
      // Resend's default account rate limit is low; keep recipient sends sequential.
      if (process.env.NODE_ENV !== "test" && !outcome.skipped) await new Promise(resolve => setTimeout(resolve, 600));
    }
    return result;
  }
  private async deliveryIsRelevant(item: Delivery, now: Date): Promise<boolean> {
    if (item.registrationId) {
      const registration = await this.source.getRegistration(item.registrationId);
      if (!registration || ((item.kind === "waitlist" || item.kind === "waitlist-admin") !== (registration.status === "WAITLISTED"))) return false;
      const eventId = customEventIdFromRegistrationKey(registration.editionId);
      if (eventId) {
        const event = await this.source.getCustomEvent(eventId);
        if (!event || event.eventDate <= now || event.eventDate.getTime() !== new Date(item.eventDate).getTime() || (item.kind !== "waitlist-admin" && item.scopeKey !== `${registration.id}:revision:${event.notificationRevision}`)) return false;
      }
      if (!eventId && registrationEventDate(registration)?.getTime() !== new Date(item.eventDate).getTime()) return false;
      if (item.kind === "waitlist-admin") return item.email === CONTACT_EMAIL;
      // A retry must not contact a removed member or the previous account/contact address.
      return (await getRegistrationRecipients(registration, this.source)).some(recipient => recipient.email === item.email);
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
      const result = await this.database.query(`SELECT id, registration_id AS "registrationId", scope_key AS "scopeKey", user_id AS "userId", team_id AS "teamId", week_id AS "weekId", kind, email, payload,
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
    const scope = event ? `${registrationId}:revision:${event.notificationRevision}` : registration && `${registrationId}:date:${registrationEventDate(registration)?.toISOString()}`;
    if (this.database) {
      const result = await this.database.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE sent_at IS NULL AND cancelled_at IS NULL)::int AS pending FROM app_email_deliveries WHERE registration_id = $1 AND kind = 'reminder' AND ($2::text IS NULL OR scope_key = $2)", [registrationId, scope ?? null]);
      return result.rows[0].total > 0 && result.rows[0].pending === 0;
    }
    const entries = Array.from(this.deliveries.values()).filter(item => item.registrationId === registrationId && item.kind === "reminder" && (!scope || item.scopeKey === scope));
    return entries.length > 0 && entries.every(item => item.sentAt || item.cancelledAt);
  }
}
export const notifications = new NotificationService();
