import { fillTables } from "./booking.js";
import { reschedule, stageBooking, eventInfo } from "./booking-mail.js";
import { notifications } from "./notifications.js";
import { customEventIdFromRegistrationKey } from "../shared/custom-events.js";
import { defaultClues } from "./clue-translations.js";
import { eligibleEdition, puzzleSchedule, weekReference, weekView } from "../shared/puzzle-week.js";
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
  const editions = getFullSchedule(bucharestParts(now).year, now).map(ed => ({
    ...ed, secretClue: defaultClues["s" + ed.seasonNumber + "-e" + ed.editionNumber] ?? "",
  }));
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
  const eligible = saved?.editions.filter(eligibleEdition);
  if (eligible && !eligible.some(ed => +getEditionDateTime(ed) + 4 * 3600000 > Date.now())) return null;
  const state = getCurrentOrNextEdition(new Date(), eligible);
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
  app.post("/api/admin/editions/:id/cancel", checkAuth, async (req, res) => {
    const id = req.params.id;
    if (req.body?.confirm !== id) return void res.sendStatus(400);
    try {
      await storage.withTeamMutation(tx => tx.withEditionMutation(id, async locked => {
        const custom = customEventIdFromRegistrationKey(id);
        if (custom) {
          const event = await locked.getCustomEvent(custom);
          if (!event || event.eventDate <= new Date()) throw new RangeError();
          if (await locked.readContent("cancelled:" + id)) return;
          await locked.writeContent("cancelled:" + id, true);
          await locked.saveCustomEvent({ ...event, isPublished: false, registrationOpen: false, updatedAt: new Date() });
        } else {
          const data = await calendar(locked);
          const ed = data.editions.find(e => e.id === id);
          if (!ed || getEditionDateTime(ed) <= new Date()) throw new RangeError();
          if (ed.cancelled) return;
          ed.cancelled = true;
          await locked.writeContent("calendar", data);
        }
        for (const row of await locked.getRegistrations(id)) {
          await locked.invalidateMail(row.id);
          await locked.deleteContent("booking-access:" + row.id);
          await stageBooking(locked, row, "event-cancelled");
        }
      }));
      await notifications.flush(id);
      res.json({ ok: true });
    } catch { res.status(409).json({ message: "Ediția nu a putut fi anulată." }); }
  });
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
          for (const [id, value] of changes) if (value > (previous.get(id) ?? 0)) await fillTables(locked, id);
        });
      });
      await notifications.flush();
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof RangeError || error instanceof z.ZodError) return void res.status(400).json({ message: error instanceof RangeError ? error.message : "Date invalide." });
      res.status(500).json({ message: "Calendarul nu a putut fi salvat." });
    }
  });
  app.get("/api/admin/seasons", checkAuth, async (_req, res) => {
    const data = await calendar(storage);
    res.json(data.seasons.map(s => ({ ...s, years: seasonYears(data, s.number) })));
  });
  app.get("/api/admin/game-weeks", checkAuth, async (req, res) => {
    try {
      const now = new Date();
      const data = await calendar(storage, now);
      const schedule = puzzleSchedule(data.editions);
      const current = schedule.current(now).weekIndex;
      const parsed = z.coerce.number().int().min(0).max(10000).safeParse(req.query.index ?? current);
      if (!parsed.success) return void res.sendStatus(400);
      const index = parsed.data;
      const selected = puzzleSchedule((await calendar(storage, weekReference(index))).editions).week(index);
      res.set("Cache-Control", "no-store").json({ current, selected: weekView(selected), conflicts: selected.conflict ? selected.candidates.map(e => e.id) : [],
        last: Math.max(current + 52, ...Array.from(schedule.links.values())) });
    } catch { res.status(503).json({message: "Calendar indisponibil."}); }
  });
  app.patch("/api/admin/editions/:id/game-week", checkAuth, async (req, res) => {
    try {
      const { index } = z.object({ index: z.union([z.literal("auto"), z.null(), z.number().int().min(0).max(10000)]) }).parse(req.body);
      await storage.withTeamMutation(async source => {
        const data = await calendar(source);
        const ed = data.editions.find(e => e.id === req.params.id);
        if (!ed) throw new RangeError();
        if (index === "auto") delete ed.gameWeekIndex;
        else ed.gameWeekIndex = index;
        await source.writeContent("calendar", data);
      });
      res.json({ok:true});
    } catch { res.status(400).json({message: "Verifică ediția și săptămâna."}); }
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
            if (edition.cancelled) throw new RangeError("Ediția a fost anulată.");
            const before = getEditionDateTime(edition);
            const first = (await locked.getRegistrations(edition.id))[0];
            edition.instant = instant;
            await locked.writeContent("calendar", data);
            if (first && before > new Date()) await reschedule(locked, edition.id, date, (await eventInfo(locked, first)).venue, before);
            else await locked.rescheduleCustomRegistrations(edition.id, date);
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
      if (input.action === "date") await notifications.flush(input.id);
      res.json(result);
    } catch (e) {
      if (e instanceof RangeError || e instanceof z.ZodError) return void res.status(400).json({ message: e instanceof RangeError ? e.message : "Date invalide." });
      res.status(500).json({ message: "Calendarul nu a putut fi salvat." });
    }
  });
}

export function seasonYears(schedule: Calendar, number: number) {
  const dates = schedule.editions.filter(ed => ed.seasonNumber === number).map(ed => getEditionDateTime(ed));
  return dateYears(dates, schedule.seasons.find(s => s.number === number)?.startYear);
}

export function dateYears(dates: Date[], fallback?: number) {
  const years = dates.filter(date => Number.isFinite(+date)).map(date => bucharestParts(date).year);
  if (!years.length) return String(fallback ?? "—");
  const first = Math.min(...years), last = Math.max(...years);
  return first === last ? String(first) : first + "–" + last;
}

export async function activeGameWeek(source: IStorage, now = new Date()) {
  return puzzleSchedule((await calendar(source, now)).editions).current(now);
}
