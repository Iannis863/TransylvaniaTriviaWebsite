import { bookingKinds, mailKinds, variables } from "../shared/mail.js";
import { z } from "zod";
import type { Express, RequestHandler } from "express";
import { getWeeklyGameData, type WeeklyGameData } from "../client/src/lib/weeklyGames.js";
import countries from "../shared/countries.js";
import { puzzleSchedule, weekReference, weekView } from "../shared/puzzle-week.js";
import { applyTargetMove, initialTargetTokens, TARGET_OPERATORS, type TargetPuzzle } from "../shared/target-game.js";
import { storage } from "./storage.js";
import { calendar } from "./calendar.js";

const week = z.coerce.number().int().min(0).max(10000);
const language = z.enum(["ro", "en"]);
const label = z.string().trim().min(1).max(120);
const games = z.object({
  wordleWord: z.string().trim().toUpperCase().regex(/^[A-Z]{5}$/),
  globleTarget: z.string().refine(code => Object.hasOwn(countries, code)),
  timelineEvents: z.array(z.object({ content: label, year: z.number().int().min(-100000).max(9999) })).length(5),
  connectionsGroups: z.array(z.object({ category: label, items: z.array(label).length(4) })).length(4),
  targetPuzzle: z.object({ numbers: z.array(z.number().int().min(1).max(1000)).length(3), target: z.number().int().min(0).max(1000), hint: z.string().trim().max(400) }),
});

function solve(input: z.infer<typeof games>["targetPuzzle"]): TargetPuzzle {
  const tokens = initialTargetTokens({ ...input, solution: [] });
  for (const left of tokens) for (const right of tokens) for (const operator of TARGET_OPERATORS) {
    const first = { leftId: left.id, rightId: right.id, operator };
    const pair = applyTargetMove(tokens, first);
    if (!pair) continue;
    for (const i of [0, 1]) for (const operator of TARGET_OPERATORS) {
      const second = { leftId: pair[i].id, rightId: pair[1-i].id, operator };
      if (applyTargetMove(pair, second)?.[0].value === input.target) return { ...input, solution: [first, second] };
    }
  }
  throw new RangeError("Ținta nu poate fi obținută cu aceste numere.");
}

export async function gameContent(index: number, lang: "ro" | "en" = "ro") {
  const [custom, schedule] = await Promise.all([storage.readContent<Partial<WeeklyGameData>>(`games:${index}:${lang}`), calendar(storage, weekReference(index))]);
  const selected = puzzleSchedule(schedule.editions).week(index);
  return { ...getWeeklyGameData(index, lang, selected.edition), ...custom, ...weekView(selected), language: lang, secretClue: null, hasEvent: !!selected.edition };
}

export function registerContent(app: Express, checkAuth: RequestHandler) {
  app.get("/api/puzzles/content/:week", async (req, res) => {
    const parsed = week.safeParse(req.params.week);
    if (!parsed.success) return void res.sendStatus(400);
    // Public play and solve validation share the same Romanian content.
    res.set("Cache-Control", "no-store").json(await gameContent(parsed.data));
  });
  app.get("/api/admin/games/:week", checkAuth, async (req, res) => {
    const index = week.safeParse(req.params.week);
    const lang = language.safeParse(req.query.language);
    if (!index.success || !lang.success) return void res.sendStatus(400);
    res.json(await gameContent(index.data, lang.data));
  });
  app.put("/api/admin/games/:week", checkAuth, async (req, res) => {
    try {
      const key = `games:${week.parse(req.params.week)}:${language.parse(req.query.language)}`;
      const input = games.parse(req.body);
      if (new Set(input.connectionsGroups.flatMap(group => group.items.map(word => word.toUpperCase()))).size !== 16)
        throw new RangeError("Folosește 16 cuvinte diferite.");
      await storage.writeContent(key, { ...input, targetPuzzle: solve(input.targetPuzzle),
        timelineEvents: input.timelineEvents.map((event,i) => ({ ...event, id: "event-" + i })),
        connectionsGroups: input.connectionsGroups.map((group,i) => ({ ...group, difficulty: i + 1 })),
      });
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({ message: error instanceof RangeError ? error.message : "Verifică toate câmpurile jocurilor." });
    }
  });
  app.put("/api/admin/emails", checkAuth, async (req, res) => {
    const input = z.object({ kind: z.enum(mailKinds),
      language, member: z.boolean(), subject: z.string().trim().max(180).regex(/^[^\r\n]*$/), message: z.string().trim().max(3000) }).safeParse(req.body);
    if (!input.success) return void res.status(400).json({ message: "Date invalide." });
    const { kind, language: lang, member, subject, message } = input.data;
    if((kind.endsWith("-admin") && lang!=="ro") || (member && !bookingKinds.some(k=>k===kind && k!=="owner")) ||
      [...(subject+message).matchAll(/\{(\w+)\}/g)].some(match=>!variables(kind).includes(match[1]))) {
      return void res.status(400).json({message:"Verifică variabilele și destinatarul."});
    }
    await storage.writeContent(`email:${lang}:${kind}:${member}`, { subject, message });
    res.json({ ok: true });
  });
}
