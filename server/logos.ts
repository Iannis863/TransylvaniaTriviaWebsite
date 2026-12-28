import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { artwork, logoUrl, initialLogos, type Asset, type LogoChoice, type LogoSettings, type LogoStatus, type LogoWindow } from "../shared/logos.js";
import { bucharestInputToISO } from "../shared/custom-events.js";
import { bucharestDateKey, bucharestParts } from "../shared/event-time.js";
import { eligibleEdition } from "../shared/puzzle-week.js";
import { getEditionDateTime, getFullSchedule, type ScheduleEdition } from "../shared/schedule.js";
import type { IStorage } from "./storage.js";
import type { Calendar } from "./calendar.js";

const asset = z.enum(Object.keys(artwork) as [Asset, ...Asset[]]);
const date = z.string().date().refine(d => d >= "2026-01-01" && d < "2100-01-01");
const schema = z.object({
  revision: z.number().int().nonnegative(),
  transition: z.boolean(),
  windows: z.array(z.object({ asset, start: date, end: date, annual: z.boolean(), enabled: z.boolean() }).strict()).max(40),
  finale: z.object({ enabled: z.boolean(), asset, editions: z.record(z.string().regex(/^[1-9]\d*$/), z.string().min(1).max(100)) }).strict(),
  override: z.object({ asset, until: z.string().length(16) }).strict().nullable(),
}).strict();

type Span = Pick<LogoWindow, "start" | "end" | "asset">;
const transition: Span = { start: "2026-12-23", end: "2027-01-02", asset: "craciun" };
const year = (day: string) => Number(day.slice(0, 4));
const shift = (key: string, days: number) => new Date(Date.parse(key) + days * 86400000).toISOString().slice(0, 10);
const intersects = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
const active = (span: Span, key: string) => span.start <= key && key < span.end;
const until = (s: LogoSettings) => s.override ? Date.parse(bucharestInputToISO(s.override.until)) : 0;

function windows(s: LogoSettings, years: Set<number>) {
  const spans: Span[] = s.transition ? [transition] : [];
  for (const w of s.windows) {
    if (!w.enabled) continue;
    if (!w.annual) spans.push(w);
    else for (const y of years) {
      if (y < year(w.start)) continue;
      spans.push({ asset: w.asset, start: y + w.start.slice(4), end: (y + year(w.end) - year(w.start)) + w.end.slice(4) });
    }
  }
  return spans;
}

export function validateLogos(input: unknown, editions: ScheduleEdition[], now: number) {
  const s = schema.parse(input);
  if (s.override && until(s) <= now) throw new RangeError("Alege o oră de expirare în viitor.");
  for (const [season, id] of Object.entries(s.finale.editions)) {
    if (!editions.some(e => e.id === id && e.seasonNumber === Number(season))) throw new RangeError("Verifică ediția finalei.");
  }
  for (const w of s.windows) {
    if (w.start >= w.end || (w.annual && (w.end >= (year(w.start) + 1) + w.start.slice(4)
      || [w.start, w.end].some(d => d.endsWith("02-29"))))) throw new RangeError("Verifică datele. Pentru 29 februarie alege o singură apariție.");
  }
  // With no recurring leap-day boundaries, the last two years also cover future annual pairs.
  const ranges = windows(s, new Set(Array.from({ length: 76 }, (_, i) => 2026 + i))).sort((a,b) => a.start.localeCompare(b.start));
  for (let i = 1; i < ranges.length; i++) {
    if (intersects(ranges[i-1], ranges[i])) throw new RangeError("Intervalele active se suprapun la " + ranges[i].start + ".");
  }
  return s;
}

function schedule(saved: Calendar | undefined, now: Date) {
  if (saved) return saved;
  const editions = getFullSchedule(bucharestParts(now).year, now);
  return { editions, seasons: editions.filter(e => e.editionNumber === 1).map(e => ({ number: e.seasonNumber })) };
}
function editionDay(e: ScheduleEdition) {
  if (!e.instant && !e.year) return;
  const instant = getEditionDateTime(e);
  if (Number.isFinite(+instant)) return bucharestDateKey(instant);
}

export function resolveLogo(s: LogoSettings, saved: Calendar | undefined, base: string, now: number): LogoStatus {
  const warnings: string[] = [];
  const finals: Span[] = [];
  const cal = schedule(saved, new Date(now));
  if (s.finale.enabled) for (const { number } of cal.seasons) {
    const group = cal.editions.filter(e => e.seasonNumber === number && eligibleEdition(e));
    const selected = s.finale.editions[number];
    // Both bundled calendars explicitly designate edition 15. New seasons require a link.
    const final = group.find(e => selected ? e.id === selected : (number === 1 || number === 2) && e.editionNumber === 15);
    const day = final && editionDay(final);
    if (!day || !final) {
      warnings.push("Sezonul " + number + " · în așteptarea unei finale publicate.");
      continue;
    }
    const previous = group.filter(e => e.editionNumber < final.editionNumber).map(editionDay).filter((d): d is string => !!d).sort().at(-1);
    const start = [shift(day, -6), previous ? shift(previous, 1) : ""].sort()[1];
    if (start <= day) finals.push({ start, end: shift(day, 1), asset: s.finale.asset });
    else warnings.push("Sezonul " + number + " · verifică ordinea edițiilor.");
  }
  const expiry = until(s);
  const today = bucharestDateKey(new Date(now));
  const years = new Set<number>();
  for (const key of [today, bucharestDateKey(new Date(Math.max(expiry, now))), ...finals.map(f => f.start), ...s.windows.flatMap(w => [w.start, w.end])]) {
    for (const diff of [-1, 0, 1, 2]) years.add(year(key) + diff);
  }
  const calendar = windows(s, years);
  const custom = base.startsWith("/api/website/images/");
  if (custom) warnings.push("Logo-ul personalizat selectat rămâne activ în afara înlocuirilor temporare. Activează presetarea originală pentru calendar.");
  for (const f of finals) for (const w of calendar) if (intersects(f, w)) {
    warnings.push("Suprapunere din " + [f.start, w.start].sort()[1] + " cu " + artwork[w.asset] + ". Finala are prioritate în calendar.");
  }
  function choose(at: number, key: string): LogoChoice {
    const choice = (id: Asset, reason: string) => ({ src: logoUrl(id), label: artwork[id], reason });
    if (s.override && at < expiry) return choice(s.override.asset, "Înlocuire temporară");
    if (custom) return { src: base, label: "Personalizat", reason: "Presetare activă" };
    const f = finals.find(w => active(w, key));
    if (f) return choice(f.asset, "Finală de sezon");
    const w = calendar.find(w => active(w, key));
    return w ? choice(w.asset, "Calendar") : choice("Logo", "În afara intervalelor");
  }
  const current = choose(now, today);
  const result: LogoStatus = { now, current, warnings };
  const boundaries = new Set([...calendar, ...finals].flatMap(w => [w.start, w.end]));
  if (expiry > now) {
    const after = choose(expiry, bucharestDateKey(new Date(expiry)));
    if (after.src !== current.src) result.next = { ...after, at: expiry };
  }
  for (const key of [...boundaries].sort()) {
    if (key <= today || key > "2100-12-31") continue;
    const at = Date.parse(bucharestInputToISO(key + "T00:00"));
    if (at < expiry) continue;
    const next = choose(at, key);
    if (next.src !== current.src) {
      if (!result.next || result.next.at > at) result.next = { ...next, at };
      break;
    }
  }
  return result;
}

export async function seedLogos(source: IStorage) {
  if (await source.readContent("logos")) return;
  await source.withEditionMutation("website", async tx => {
    if (!await tx.readContent("logos")) await tx.writeContent("logos", initialLogos);
  });
}

export function registerLogos(app: Express, auth: RequestHandler, source: IStorage) {
  const path = "/api/admin/website/logos";
  app.all(path, auth, async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      if (!["POST","GET","HEAD"].includes(req.method)) return void res.sendStatus(405);
      const load = async (tx: IStorage) => {
        const home = await tx.readHomeContent();
        let settings = home.logos ?? initialLogos;
        const now = Date.now();
        if (settings.override && until(settings) <= now) settings = { ...settings, override: null };
        const cal = schedule(home.calendar, new Date(now));
        const preview = req.method === "POST" && req.body?.preview !== undefined;
        const at = preview ? Date.parse(bucharestInputToISO(z.string().length(16).parse(req.body.preview))) : now;
        if (req.method === "POST") {
          const draft = validateLogos(req.body?.settings, cal.editions, now);
          if (draft.revision !== settings.revision) throw new RangeError("Datele s-au schimbat. Reîncarcă pagina.");
          settings = draft;
          if (!preview) {
            settings.revision++;
            await tx.writeContent("logos", settings);
          }
        }
        const status = resolveLogo(settings, home.calendar, home.website?.logo ?? "", at);
        return { ...status, settings, seasons: cal.seasons.map(({number}) => ({
          number, editions: cal.editions.filter(e => e.seasonNumber === number).map(e =>
            ({ id: e.id, label: "#" + e.editionNumber + " · " + (editionDay(e) ?? "fără dată") + (eligibleEdition(e) ? "" : " · inactivă") }))
        })) };
      };
      res.json(req.method === "POST" && req.body?.preview === undefined ? await source.withEditionMutation("website", load) : await load(source));
    } catch (error) {
      if (error instanceof RangeError || error instanceof z.ZodError) return void res.status(400).json({ message: error instanceof RangeError ? error.message : "Verifică datele și imaginile." });
      next(error);
    }
  });
}
