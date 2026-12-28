import { eventInfo, cutoff, stageBooking, registrationEventDate } from "./booking-mail.js";
import { eligibleEdition } from "../shared/puzzle-week.js";
import type { IStorage } from "./storage.js";
import type { InsertRegistration, Registration } from "../shared/schema.js";
import type { Calendar } from "./calendar.js";
import { teamSize, capacityPolicy, expandedCapacity } from "../shared/booking.js";
import { customEventIdFromRegistrationKey } from "../shared/custom-events.js";

function policyFor(schedule: Calendar | undefined, id: string, previous?: number) {
  const edition = schedule?.editions.find(ed => ed.id === id);
  const season = schedule?.seasons.find(item => item.number === edition?.seasonNumber);
  return capacityPolicy(edition?.capacity, season?.capacityRules, previous);
}

// Called inside the same edition transaction for signups, approvals, and capacity edits.
export async function bookTeam(source: IStorage, data: InsertRegistration, initialCapacity: number): Promise<Registration> {
  const eventId = customEventIdFromRegistrationKey(data.editionId);
  const event = eventId ? await source.getCustomEvent(eventId) : undefined;
  if (eventId && (!event || !event.isPublished || !event.registrationOpen || event.eventDate <= new Date())) throw new Error("EVENT_CLOSED");
  const schedule = eventId ? undefined : await source.readContent<Calendar>("calendar");
  if (!eventId && data.eventDate) {
    // Recheck after acquiring the edition lock in case an admin moved it during signup.
    const edition = schedule?.editions.find(item => item.id === data.editionId);
    if (schedule && (!edition || !eligibleEdition(edition))) throw new Error("DATE_CHANGED");
    const instant = edition?.instant;
    if (instant && (+new Date(instant) !== +data.eventDate || Date.parse(instant) <= Date.now())) throw new Error("DATE_CHANGED");
  }
  await fillTables(source, data.editionId);
  const current = await source.getRegistrations(data.editionId);
  if (current.some(item => item.teamName.trim().toLowerCase() === data.teamName.trim().toLowerCase() || (data.teamId && item.teamId === data.teamId))) throw new Error("DUPLICATE_REGISTRATION");
  const confirmed = current.filter(item => item.status === "CONFIRMED").length;
  const previous = event ? undefined : await source.getEditionCapacityOverride(data.editionId);
  const policy = policyFor(schedule, data.editionId, previous);
  const capacity = event ? event.maxTeams : expandedCapacity(confirmed, previous ?? (schedule ? 0 : initialCapacity), policy);
  // Existing waiting teams keep priority when a place is freed.
  const status = confirmed < capacity && !current.some(item => item.status === "WAITLISTED") ? "CONFIRMED" : "WAITLISTED";
  const registration = await source.createRegistration({ ...data, ...(event ? { eventDate: event.eventDate } : {}), status });
  if (!event) await source.setEditionCapacityOverride(data.editionId, expandedCapacity(confirmed + (status === "CONFIRMED" ? 1 : 0), capacity, policy));
  if (registration.eventDate) {
    await stageBooking(source, registration, status === "CONFIRMED" ? "confirmation" : "waitlist");
    if (status === "CONFIRMED") await source.markConfirmationQueued(registration.id);
    else await source.markWaitlistQueued(registration.id);
  }
  return registration;
}

export async function approveTeam(source: IStorage, id: string): Promise<Registration | undefined> {
  const registration = await source.getRegistration(id);
  if (!registration) return undefined;
  if (!registration.eventDate || new Date(registration.eventDate) <= new Date()) throw new Error("EVENT_CLOSED");
  if (registration.status === "CONFIRMED") return registration;
  const eventId = customEventIdFromRegistrationKey(registration.editionId);
  const event = eventId ? await source.getCustomEvent(eventId) : undefined;
  if (!(await eventInfo(source, registration)).active) throw new Error("EVENT_CLOSED");
  const bookings = await source.getRegistrations(registration.editionId);
  const confirmed = bookings.filter(item => item.status === "CONFIRMED").length;
  const previous = event ? undefined : await source.getEditionCapacityOverride(registration.editionId);
  const policy = event ? undefined : policyFor(await source.readContent<Calendar>("calendar"), registration.editionId, previous);
  if (event && confirmed >= event.maxTeams) {
    if (confirmed >= 1000) throw new Error("CUSTOM_EVENT_FULL");
    await source.saveCustomEvent({ ...event, maxTeams: confirmed + 1, updatedAt: new Date() });
  }
  const result = await source.confirmRegistration(id);
  if (!event) await source.setEditionCapacityOverride(registration.editionId, expandedCapacity(confirmed + 1, previous, policy));
  if (result) {
    await source.invalidateMail(id, ["waitlist", "waitlist-admin"]);
    await stageBooking(source, result, "promotion", { promotion: {
      manual: true, occupied: confirmed + 1, remaining: bookings.length - confirmed - 1,
      late: Date.now() >= +cutoff(registration.eventDate),
    } });
    await fillTables(source, registration.editionId);
  }
  return result;
}

// Sort privately so neither timestamps nor tie-breaking IDs reach the public list.
export function publicWaitingList(rows: Registration[]) {
  return rows.filter(row => row.status === "WAITLISTED")
    .sort((a, b) => +a.registeredAt - +b.registeredAt || a.id.localeCompare(b.id))
    .map(({ teamName, memberCount }) => ({ teamName, memberCount }));
}

// Always under the edition lock. A team consumes one table at every valid size.
export async function fillTables(source: IStorage, editionId: string, now = new Date()) {
  const all = await source.getRegistrations(editionId);
  const waiting = all.filter(r => r.status === "WAITLISTED").sort((a, b) => +a.registeredAt - +b.registeredAt || a.id.localeCompare(b.id));
  if (!waiting.length) return;
  const { active, date, event, calendar } = await eventInfo(source, waiting[0]);
  if (!active || !date || date <= now) return;
  const previous = await source.getEditionCapacityOverride(editionId);
  const policy = policyFor(calendar, editionId, previous);
  let occupied = all.length - waiting.length;
  let capacity = event?.maxTeams ?? expandedCapacity(occupied, previous, policy);
  for (const entry of waiting) {
    if (occupied >= capacity) break;
    if (entry.memberCount < teamSize.min || entry.memberCount > teamSize.max || registrationEventDate(entry)?.getTime() !== date.getTime()) continue;
    const updated = await source.confirmRegistration(entry.id);
    if (!updated) continue;
    occupied++;
    await source.invalidateMail(updated.id, ["waitlist", "waitlist-admin"]);
    await stageBooking(source, updated, "promotion", { promotion: { occupied, remaining: all.length - occupied, late: now >= cutoff(date) } }, now);
    if (!event) capacity = expandedCapacity(occupied, capacity, policy);
  }
  if (!event && capacity !== previous) await source.setEditionCapacityOverride(editionId, capacity);
}

export async function editBooking(source: IStorage, r: Registration, data: Parameters<IStorage["updateRegistration"]>[1]) {
  const ownerChanged = !r.teamId && data.email !== undefined && data.email !== r.email;
  const changed = data.memberCount !== undefined && data.memberCount !== r.memberCount;
  if (!Object.entries(data).some(([key, value]) => r[key as keyof Registration] !== value)) return r;
  if (changed) {
    if (!Number.isInteger(data.memberCount) || data.memberCount! < teamSize.min || data.memberCount! > teamSize.max) throw new RangeError();
    const { event, calendar } = await eventInfo(source, r);
    const previous = await source.getEditionCapacityOverride(r.editionId);
    const occupied = (await source.getRegistrations(r.editionId)).filter(row => row.status === "CONFIRMED").length;
    const limit = event?.maxTeams ?? expandedCapacity(0, previous, policyFor(calendar, r.editionId, previous));
    if (r.status === "CONFIRMED" && data.memberCount! > r.memberCount && occupied > limit) throw new RangeError();
  }
  const updated = await source.updateRegistration(r.id, { ...data, ...(ownerChanged ? { accessEpoch: r.accessEpoch + 1 } : {}) });
  if (!updated) throw new Error("Booking missing");
  if (changed) await stageBooking(source, updated, "headcount", { oldCount: r.memberCount, count: updated.memberCount });
  else if (ownerChanged) await stageBooking(source, updated, "owner");
  return updated;
}

export async function releaseTable(source: IStorage, r: Registration) {
  const { date, active } = await eventInfo(source, r);
  await source.invalidateMail(r.id);
  if (active && date && date > new Date()) await stageBooking(source, r, r.status === "CONFIRMED" ? "cancelled" : "withdrawn");
  await source.deleteContent("booking-access:" + r.id);
  if (!await source.deleteRegistration(r.id)) throw new Error("Booking missing");
  if (active && r.status === "CONFIRMED") await fillTables(source, r.editionId);
}

export async function removeBooking(source: IStorage, id: string) {
  const row = await source.getRegistration(id);
  if (!row) return;
  return source.withEditionMutation(row.editionId, async tx => {
    const current = await tx.getRegistration(id);
    if (!current) return;
    await releaseTable(tx, current);
    return current.editionId;
  });
}

export async function rotateTeamAccess(source: IStorage, teamId: string, remove = false) {
  const ids = (await source.getRegistrations()).filter(r => r.teamId === teamId).map(r => r.editionId);
  if (!ids.length) return;
  await source.withEditionMutation(ids, async tx => {
    for (const r of (await tx.getRegistrations()).filter(row => row.teamId === teamId)) {
      if (remove) await releaseTable(tx, r);
      else {
        const updated = await tx.updateRegistration(r.id, { accessEpoch: r.accessEpoch + 1 });
        if (updated && (await eventInfo(tx, updated)).active) await stageBooking(tx, updated, "owner");
      }
    }
  });
}
