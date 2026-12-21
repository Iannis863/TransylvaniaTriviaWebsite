import type { AcquisitionReport } from "../shared/acquisition.js";
import { customEventRegistrationKey } from "../shared/custom-events.js";
import { calendar, seasonYears } from "./calendar.js";
import { acquisitionName, isCompletedSource } from "./acquisition-identity.js";
import type { IStorage } from "./storage.js";

export async function acquisitionReport(storage: IStorage, season = "", edition = ""): Promise<AcquisitionReport> {
  const [bookings, answers, schedule, events] = await Promise.all([
    storage.getRegistrations(), storage.getAcquisitions(), calendar(storage), storage.getCustomEvents(),
  ]);
  const editions = new Map<string, AcquisitionReport["editions"][number]>();
  const years = new Map(schedule.seasons.map(s => [s.number, seasonYears(schedule, s.number)]));
  for (const ed of schedule.editions) {
    const year = years.get(ed.seasonNumber) ?? seasonYears(schedule, ed.seasonNumber);
    const label = `Sezonul ${ed.seasonNumber} (${year})`;
    editions.set(ed.id, { id: ed.id, season: label, label: `${label} · Ediția ${ed.editionNumber}` });
  }
  for (const event of events) {
    const id = customEventRegistrationKey(event.id);
    editions.set(id, { id, season: "Evenimente speciale", label: event.name });
  }
  // Archived edition identifiers may no longer be present in the current calendar.
  for (const { editionId: id } of [...bookings, ...answers]) {
    if (editions.has(id)) continue;
    const match = /^(?:(\d{4})-)?s(\d+)-e(\d+)$/.exec(id);
    const group = match ? `Sezonul ${match[2]} (${match[1] ?? 2026})` : "Arhivă";
    editions.set(id, { id, season: group, label: match ? `${group} · Ediția ${match[3]}` : id });
  }
  const inScope = (id: string) => (!season || editions.get(id)?.season === season) && (!edition || id === edition);
  const identities = new Set(bookings.filter(b => inScope(b.editionId)).map(b => acquisitionName(b.teamName)));
  const referrals = new Map<string, { name: string; count: number }>();
  let unnamedReferrals = 0;
  // The table contains one original answer per normalized name across seasons.
  const selected = answers.filter(a => isCompletedSource(a.source) && inScope(a.editionId));
  const records = selected.sort((a, b) => +b.answeredAt - +a.answeredAt).map(a => {
    identities.add(a.normalizedName);
    if (a.source === "team") {
      if (!a.referrer) unnamedReferrals++;
      else {
        const key = acquisitionName(a.referrer);
        const item = referrals.get(key) ?? { name: a.referrer, count: 0 };
        item.count++;
        referrals.set(key, item);
      }
    }
    return { teamName: a.teamName, source: a.source, referrer: a.referrer, sourceDetails: a.sourceDetails,
      editionId: a.editionId, answeredAt: a.answeredAt.toISOString() };
  });
  return { editions: [...editions.values()], total: identities.size, records,
    referrals: [...referrals.values()].sort((a,b) => b.count - a.count), unnamedReferrals };
}
