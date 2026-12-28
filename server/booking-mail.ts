import { randomUUID } from "node:crypto";
import { getFullSchedule, getEditionDateTime } from "../shared/schedule.js";
import { bucharestParts, eventDateInBucharest, formatEventDate } from "../shared/event-time.js";
import { customEventIdFromRegistrationKey } from "../shared/custom-events.js";
import { defaultWebsite, type Website, type Venue } from "../shared/website.js";
import { eligibleEdition, puzzleSchedule } from "../shared/puzzle-week.js";
import type { Registration } from "../shared/schema.js";
import type { Calendar } from "./calendar.js";
import type { IStorage } from "./storage.js";
import { emailCopy } from "./email-copy.js";
import { buildEventEmail, buildWaitlistAlert, CONTACT_EMAIL, type EmailKind, type EmailPayload } from "./email.js";

export interface Recipient { email: string; name: string; isCaptain: boolean; }
export async function getRegistrationRecipients(registration: Registration, source: IStorage): Promise<Recipient[]> {
  const recipients = new Map<string, Recipient>();
  const add = (email: string, name: string, isCaptain: boolean) => {
    const key = email.trim().toLowerCase();
    if (key && !recipients.has(key)) recipients.set(key, { email: key, name, isCaptain });
  };
  const team = registration.teamId ? await source.getTeam(registration.teamId) : undefined;
  if (team) {
    // The team's current leader is authoritative, including after leadership transfers.
    const [leader, members] = await Promise.all([source.getUser(team.leaderId), source.getTeamMembers(team.id)]);
    if (leader?.teamId === team.id) add(leader.email, leader.name, true);
    for (const member of members) add(member.email, member.name, member.id === team.leaderId && member.teamId === team.id);

  } else if (!registration.teamId) {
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
export interface Delivery {
  context?: MailContext; attempts?: number; outcome?: string; attemptStartedAt?: Date;
  id: string; registrationId: string | null; scopeKey: string;
  userId: string | null; teamId: string | null; weekId: string | null;
  kind: EmailKind | "waitlist-admin" | "promotion-admin" | "welcome" | "games-completed"; email: string; payload: EmailPayload;
  eventDate: Date; sentAt: Date | null; lockedUntil: Date | null;
  cancelledAt: Date | null; lastAttemptAt: Date | null; lastError: string | null;
}
export interface MailContext {
  editionId?: string; revision?: number; oldDetails?: string; oldCount?: number; count?: number;
  edition?: string; promotion?: { occupied: number; remaining: number; late: boolean; manual?: boolean };
}
export function eventHour(date: Date, hour: number) {
  const { year, month, day } = bucharestParts(date);
  return new Date(+eventDateInBucharest(year, month - 1, day) + (hour - 20) * 3600000);
}
export function cutoff(date: Date) { return new Date(Math.min(+eventHour(date, 19), +date)); }
export function reminderIsDue(r: Registration, now = new Date()) {
  const date = registrationEventDate(r);
  return !!date && r.status === "CONFIRMED" && !r.reminderSent && now < date && now >= eventHour(date, 12)
    && new Date(r.confirmedAt ?? r.registeredAt) < eventHour(date, 12);
}
export async function eventInfo(source: IStorage, r: Registration) {
  const id = customEventIdFromRegistrationKey(r.editionId);
  const event = id ? await source.getCustomEvent(id) : undefined;
  const calendar = id ? undefined : await source.readContent<Calendar>("calendar");
  const ed = calendar?.editions.find(e => e.id === r.editionId);
  const date = event?.eventDate ?? (ed ? getEditionDateTime(ed) : registrationEventDate(r));
  const venue = event ? { name: event.venue, short: event.venue, address: event.address }
    : (await source.readContent<Website>("website") ?? defaultWebsite).venue;
  const active = !!date && (id ? !!event?.isPublished : ed ? eligibleEdition(ed) : !calendar);
  return { date, active, venue, event, calendar };
}
export function reminderScope(r: Registration, date: Date, customRevision?: number) {
  const base = customRevision === undefined ? r.id + ":date:" + date.toISOString() : r.id + ":revision:" + customRevision;
  return r.scheduleRevision && customRevision === undefined ? base + ":r" + r.scheduleRevision : base;
}
export async function bookingDetails(source: IStorage, r: Registration, kind: EmailKind, recipient: Recipient,
  ctx: MailContext, now: Date, info?: Awaited<ReturnType<typeof eventInfo>>) {
  const { event, venue, date, calendar } = info ?? await eventInfo(source, r);
  const week = !event && ["confirmation", "promotion"].includes(kind)
    ? puzzleSchedule(calendar?.editions ?? getFullSchedule(bucharestParts(now).year, now)).current(now) : null;
  const copy = await emailCopy(source, kind, r.language, { ...recipient, teamName: r.teamName, venueName: venue.name, eventDate: date });
  return {
    ...recipient, teamName: r.teamName, memberCount: ctx.count ?? r.memberCount,
    waiting: r.status === "WAITLISTED", language: r.language, copy, eventDate: date!, venue, customEvent: event,
    oldCount: ctx.oldCount, oldDetails: ctx.oldDetails, games: week?.edition?.id === r.editionId && !!week.edition && +getEditionDateTime(week.edition) === +date!
  };
}

// Called on the transaction's storage connection. Only redacted messages are persisted.
export async function stageBooking(source: IStorage, r: Registration, kind: EmailKind, ctx: MailContext = {}, now = new Date()) {
  const info = await eventInfo(source, r);
  const { date, event, active } = info;
  if (!active && !event && kind !== "event-cancelled") return;
  if (!date || (customEventIdFromRegistrationKey(r.editionId) && !event)) return;
  const terminal = ["cancelled", "withdrawn", "event-cancelled"].includes(kind);
  if (!terminal && date <= now) return;
  const base = reminderScope(r, date, event?.notificationRevision);
  const scopeKey = ["confirmation", "waitlist", "reminder"].includes(kind) ? base : r.id + ":v" + r.bookingVersion;
  const context = { ...ctx, editionId: r.editionId, revision: r.scheduleRevision };
  const item = {
    registrationId: terminal ? null : r.id, scopeKey, context, userId: null, teamId: null, weekId: null,
    eventDate: terminal ? new Date(+now + 7 * 86400000) : date, sentAt: null, lockedUntil: null, cancelledAt: null, lastAttemptAt: null, lastError: null
  };
  for (const person of await getRegistrationRecipients(r, source)) {
    if (kind === "owner" && !person.isCaptain) continue;
    const payload = buildEventEmail(kind, await bookingDetails(source, r, kind, person, context, now, info));
    await source.stageMail({ ...item, id: randomUUID(), kind, email: person.email, payload });
  }
  if (kind === "waitlist" || ctx.promotion) {
    const alert = ctx.promotion ? "promotion-admin" : "waitlist-admin";
    const copy = await emailCopy(source, alert, "ro", { teamName: r.teamName });
    const payload = buildWaitlistAlert(r.teamName, r.memberCount, date, event?.name ?? r.editionId, ctx.promotion, copy);
    await source.stageMail({ ...item, scopeKey: r.id, id: randomUUID(), kind: alert, email: CONTACT_EMAIL, payload });
  }
}

export async function reschedule(source: IStorage, editionId: string, date: Date, previous: Venue, oldDate?: Date) {
  const rows = await source.getRegistrations(editionId);
  if (!rows.length) return;
  const before = oldDate ?? registrationEventDate(rows[0])!;
  if (+before === +date) {
    // Venue-only changes do not reset an already accepted reminder.
    for (const row of rows) {
      const updated = await source.updateRegistration(row.id, { accessEpoch: row.accessEpoch + 1 });
      if (updated) await stageBooking(source, updated, "rescheduled", { oldDetails: formatEventDate(before, row.language) + " · " + previous.name + " · " + previous.address });
    }
    return;
  }
  await source.rescheduleCustomRegistrations(editionId, date);
  for (const r of await source.getRegistrations(editionId)) {
    await source.invalidateMail(r.id, ["reminder", "rescheduled", "confirmation", "waitlist", "owner"]);
    await stageBooking(source, r, "rescheduled", { oldDetails: formatEventDate(before, r.language) + " · " + previous.name + " · " + previous.address });
  }
}
