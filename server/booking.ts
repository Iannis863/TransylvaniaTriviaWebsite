import type { IStorage } from "./storage.js";
import type { InsertRegistration, Registration } from "../shared/schema.js";
import type { Calendar } from "./calendar.js";
import { capacityPolicy, expandedCapacity } from "../shared/booking.js";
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
    const instant = schedule?.editions.find(item => item.id === data.editionId)?.instant;
    if (instant && (+new Date(instant) !== +data.eventDate || Date.parse(instant) <= Date.now())) throw new Error("DATE_CHANGED");
  }
  const current = await source.getRegistrations(data.editionId);
  if (current.some(item => item.teamName.trim().toLowerCase() === data.teamName.trim().toLowerCase() || (data.teamId && item.teamId === data.teamId))) throw new Error("DUPLICATE_REGISTRATION");
  const confirmed = current.filter(item => item.status === "CONFIRMED").length;
  const previous = event ? undefined : await source.getEditionCapacityOverride(data.editionId);
  const policy = policyFor(schedule, data.editionId, previous);
  const capacity = event ? event.maxTeams : expandedCapacity(confirmed, previous ?? (schedule ? 0 : initialCapacity), policy);
  // Existing waiting teams keep priority when a place is freed. Promotion is always manual.
  const status = confirmed < capacity && !current.some(item => item.status === "WAITLISTED") ? "CONFIRMED" : "WAITLISTED";
  const registration = await source.createRegistration({ ...data, ...(event ? { eventDate: event.eventDate } : {}), status });
  if (!event) await source.setEditionCapacityOverride(data.editionId, expandedCapacity(confirmed + (status === "CONFIRMED" ? 1 : 0), capacity, policy));
  return registration;
}

export async function approveTeam(source: IStorage, id: string): Promise<Registration | undefined> {
  const registration = await source.getRegistration(id);
  if (!registration) return undefined;
  if (!registration.eventDate || new Date(registration.eventDate) <= new Date()) throw new Error("EVENT_CLOSED");
  if (registration.status === "CONFIRMED") return registration;
  const eventId = customEventIdFromRegistrationKey(registration.editionId);
  const event = eventId ? await source.getCustomEvent(eventId) : undefined;
  if (eventId && !event) throw new Error("EVENT_CLOSED");
  const confirmed = (await source.getRegistrations(registration.editionId)).filter(item => item.status === "CONFIRMED").length;
  const previous = event ? undefined : await source.getEditionCapacityOverride(registration.editionId);
  const policy = event ? undefined : policyFor(await source.readContent<Calendar>("calendar"), registration.editionId, previous);
  if (event && confirmed >= event.maxTeams) {
    if (confirmed >= 1000) throw new Error("CUSTOM_EVENT_FULL");
    await source.saveCustomEvent({ ...event, maxTeams: confirmed + 1, updatedAt: new Date() });
  }
  const result = await source.confirmRegistration(id);
  if (!event) await source.setEditionCapacityOverride(registration.editionId, expandedCapacity(confirmed + 1, previous, policy));
  return result;
}

// Sort privately so neither timestamps nor tie-breaking IDs reach the public list.
export function publicWaitingList(rows: Registration[]) {
  return rows.filter(row => row.status === "WAITLISTED")
    .sort((a, b) => +a.registeredAt - +b.registeredAt || a.id.localeCompare(b.id))
    .map(({ teamName, memberCount }) => ({ teamName, memberCount }));
}
