import { capacityPolicy, defaultRules, legacySetting, expandedCapacity, validThresholds, type CapacityRules } from "../shared/booking.js";
import { z } from "zod";
import type { Express, RequestHandler } from "express";
import { bucharestInputToISO } from "../shared/custom-events.js";
import { bucharestParts } from "../shared/event-time.js";
import { getFullSchedule, getEditionDateTime, getCurrentOrNextEdition, type ScheduleEdition } from "../shared/schedule.js";
import { storage, type IStorage } from "./storage.js";

export interface Season { number: number; name: string; startYear: number; capacityRules?: CapacityRules }
export interface Calendar { seasons: Season[]; editions: ScheduleEdition[] }

export async function calendar(source: IStorage, now = new Date()): Promise<Calendar> {
  const saved = await source.readContent<Calendar>("calendar");
  if (saved) return saved;
  const editions = getFullSchedule(bucharestParts(now).year, now);
  const seasons = editions.filter(ed => ed.editionNumber === 1).map(ed => ({
    number: ed.seasonNumber, name: ed.seasonName, startYear: ed.year! - ed.yearOffset,
  }));
  return { seasons, editions };
}

export async function activeSchedule(source: IStorage) {
  const saved = await source.readContent<Calendar>("calendar");
  return scheduleState(saved);
}

export function scheduleState(saved?: Calendar) {
  const state = getCurrentOrNextEdition(new Date(), saved?.editions);
  const season = saved?.seasons.find(item => item.number === state.seasonNumber);
  return { ...state, seasonRules: season?.capacityRules };
}

const number = z.number().int().positive();
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("season"), name: z.string().trim().min(1).max(100), startYear: z.number().int().min(2026).max(2100) }),
  z.object({ action: z.literal("edition"), season: number, date: z.string(), clue: z.string().trim().max(2000), clueEn: z.string().trim().max(2000) }),
  z.object({ action: z.literal("date"), id: z.string().min(1).max(100), date: z.string() }),
]);

const limit = number.max(1000);
const tiers = z.object({ initial: limit, secondAt: limit, second: limit, thirdAt: limit, third: limit }).refine(validThresholds);
const editionSetting = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("season") }),
  z.object({ mode: z.literal("custom"), rules: tiers }),
  z.object({ mode: z.literal("fixed"), maxTeams: limit }),
]);

export function registerCalendar(app: Express, checkAuth: RequestHandler) {
  app.patch(["/api/admin/seasons/:season/capacity", "/api/admin/editions/:editionId/capacity"], checkAuth, async (req, res) => {
    try {
      const { editionId, season } = req.params;
      const rules = editionId ? undefined : tiers.parse(req.body);
      const setting = editionId ? editionSetting.parse({ mode: "fixed", ...req.body }) : undefined;
      await storage.withTeamMutation(async source => {
        const data = await calendar(source);
        const selected = editionId ? data.editions.find(ed => ed.id === editionId) : undefined;
        const target = data.seasons.find(item => item.number === (editionId ? selected?.seasonNumber : Number(season)));
        if (!target) throw new RangeError("Ediție sau sezon invalid.");
        const editions = selected ? [selected] : data.editions.filter(ed => ed.seasonNumber === target.number);
        const ids = editions.map(ed => ed.id);
        await source.withEditionMutation(ids, async locked => {
          const [previous, counts] = await Promise.all([locked.getEditionCapacityOverrides(), locked.getConfirmedCounts(ids)]);
          const changes = new Map<string, number>();
          for (const ed of editions) {
            const old = previous.get(ed.id);
            // Temporarily fixing a limit should not erase a custom pair of thresholds.
            ed.capacity = setting?.mode === "fixed" && ed.capacity && ed.capacity.mode !== "season"
              ? { ...setting, rules: ed.capacity.rules }
              : setting ?? ed.capacity ?? legacySetting(old);
            if (!setting && ed.capacity.mode !== "season") continue;
            const policy = capacityPolicy(ed.capacity, rules ?? target.capacityRules);
            const confirmed = counts.get(ed.id) ?? 0;
            if (typeof policy === "number" && policy < confirmed) throw new RangeError("Capacitatea nu poate fi sub numărul echipelor acceptate.");
            ed.maxTeams = expandedCapacity(0, 0, policy);
            const next = expandedCapacity(confirmed, 0, policy);
            if (old !== next && (old !== undefined || confirmed > 0)) changes.set(ed.id, next);
          }
          await locked.setEditionCapacityOverrides(changes);
          if (rules) target.capacityRules = rules;
          await locked.writeContent("calendar", data);
        });
      });
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof RangeError || error instanceof z.ZodError) return void res.status(400).json({ message: error instanceof RangeError ? error.message : "Date invalide." });
      res.status(500).json({ message: "Calendarul nu a putut fi salvat." });
    }
  });
  app.get("/api/admin/seasons", checkAuth, async (_req, res) => {
    res.json((await calendar(storage)).seasons);
  });
  app.post("/api/admin/seasons", checkAuth, async (req, res) => {
    try {
      const input = change.parse(req.body);
      // Serialize calendar edits with Excel publication and affected bookings.
      const result = await storage.withTeamMutation(source => source.withEditionMutation(input.action === "date" ? input.id : "calendar", async locked => {
        const data = await calendar(locked);
        if (input.action === "season") {
          const number = data.seasons.length + 1;
          data.seasons.push({ number, name: input.name, startYear: input.startYear });
          await locked.writeContent("calendar", data);
          return { number };
        }
        const instant = bucharestInputToISO(input.date);
        const date = new Date(instant);
        const { year, month, day } = bucharestParts(date);
        let edition = input.action === "date" ? data.editions.find(ed => ed.id === input.id) : undefined;
        if (data.editions.some(ed => ed !== edition && getEditionDateTime(ed).getTime() === date.getTime())) throw new RangeError("Există deja o ediție la această oră.");
        if (input.action === "edition") {
          const season = data.seasons.find(item => item.number === input.season);
          if (!season) throw new RangeError("Sezon invalid.");
          const editionNumber = data.editions.filter(ed => ed.seasonNumber === season.number).length + 1;
          const id = `${season.startYear}-s${season.number}-e${editionNumber}`;
          edition = { id, seasonName: season.name, seasonNumber: season.number, editionNumber, theme: season.name, description: "", secretClue: "", capacity: { mode: "season" }, maxTeams: (season.capacityRules ?? defaultRules).initial,
            yearOffset: year - season.startYear, monthIndex: month - 1, dayOfMonth: day, monthName: "" };
          data.editions.push(edition);
          await locked.setEditionClue(id, input.clue);
          await locked.setEditionClue(id + ":en", input.clueEn);
        } else {
          if (!edition) throw new RangeError("Ediție invalidă");
          if (getEditionDateTime(edition).getTime() !== date.getTime()) {
            await locked.rescheduleCustomRegistrations(edition.id, date);
            const season = data.seasons.find(item => item.number === edition!.seasonNumber)!;
            const ranks = (await locked.getLeaderboardSeasons()).find(item => item.id === `${season.startYear}-s${season.number}`);
            const scores = ranks?.data.editions.find(item => item.number === edition!.editionNumber);
            if (ranks && scores) {
              scores.eventDate = instant;
              await locked.saveLeaderboardSeason(ranks);
            }
          }
        }
        Object.assign(edition, { instant, year, monthIndex: month - 1, dayOfMonth: day, monthName: date.toLocaleString("ro-RO", { month: "long", timeZone: "Europe/Bucharest" }) });
        await locked.writeContent("calendar", data);
        return { number: edition.seasonNumber, id: edition.id };
      }));
      res.json(result);
    } catch (e) {
      if (e instanceof RangeError || e instanceof z.ZodError) return void res.status(400).json({ message: e instanceof RangeError ? e.message : "Date invalide." });
      res.status(500).json({ message: "Calendarul nu a putut fi salvat." });
    }
  });
}
