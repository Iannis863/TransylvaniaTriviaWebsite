import { reschedule, eventInfo } from "./booking-mail.js";
import { customEventIdFromRegistrationKey } from "../shared/custom-events.js";
import { notifications } from "./notifications.js";
import type { Express, RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { defaultWebsite, prizeGiftIcon, type Library, type Preset, type Website } from "../shared/website.js";
import { storage, type IStorage } from "./storage.js";
import { validateCustomEventLogoData, CustomEventLogoError } from "./custom-event-logo.js";

function initialLibrary(): Library {
  const presets: Preset[] = [
    { id: "cincin", section: "venue", label: defaultWebsite.venue.name, value: defaultWebsite.venue },
    { id: "insomnia", section: "venue", label: "Insomnia", value: { name: "Insomnia Cafe & Bistro", short: "Insomnia", address: "Str. Universității nr. 2, Cluj-Napoca" } },
    { id: "logo", section: "logo", label: "Transilvania Trivia", value: defaultWebsite.logo },
    { id: "title", section: "title", label: "Quiz", value: defaultWebsite.title },
    { id: "subtitle", section: "subtitle", label: "5 + 1", value: defaultWebsite.subtitle },
    { id: "prizes", section: "prizes", label: "Transilvania Trivia", value: defaultWebsite.prizes },
  ];
  return { presets, selected: { venue: "cincin", logo: "logo", title: "title", subtitle: "subtitle", prizes: "prizes" }, revision: 0 };
}

const library = async (source: IStorage) => await source.readContent<Library>("website-library") ?? initialLibrary();
export const publishedSite = async (source: IStorage) => await source.readContent<Website>("website") ?? defaultWebsite;
const text = (max: number) => z.string().trim().min(1).max(max);
const copy = (max: number) => z.object({ ro: text(max), en: z.string().trim().max(max) });
const image = text(1400000);
const common = { id: text(64).optional(), label: text(80) };
const presetSchema = z.discriminatedUnion("section", [
  z.object({ ...common, section: z.literal("venue"), value: z.object({ name: text(100), short: text(48), address: text(240) }) }),
  z.object({ ...common, section: z.literal("logo"), value: image }),
  z.object({ ...common, section: z.literal("title"), value: copy(100) }),
  z.object({ ...common, section: z.literal("subtitle"), value: copy(320) }),
  z.object({ ...common, section: z.literal("prizes"), value: z.array(z.object({ image, title: copy(120), description: copy(600) })).length(3) }),
]);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), preset: presetSchema }),
  z.object({ action: z.literal("select"), id: text(64) }),
  z.object({ action: z.literal("delete"), id: text(64) }),
]);
const assetPath = "/api/website/images/";
const assetKey = (id: string) => "website-image:" + id;
function images(data: Library) {
  return new Set(data.presets.flatMap(p => p.section === "logo" ? [p.value] : p.section === "prizes" ? p.value.map(item => item.image) : []));
}

export function registerWebsite(app: Express, checkAuth: RequestHandler) {
  app.get("/api/website/images/:id", async (req, res, next) => {
    try {
      const id = z.string().uuid().safeParse(req.params.id);
      const data = id.success ? await storage.readContent<string>(assetKey(id.data)) : null;
      if (!data) return void res.sendStatus(404);
      res.set({ "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" })
        .type("png").send(Buffer.from(data, "base64"));
    } catch (error) { next(error); }
  });
  app.get("/api/admin/website", checkAuth, async (_req, res, next) => {
    try { res.set("Cache-Control", "no-store").json(await library(storage)); } catch (error) { next(error); }
  });
  app.post("/api/admin/website", checkAuth, async (req, res, next) => {
    try {
      const input = command.parse(req.body);
      const updated = await storage.withTeamMutation(async tx=>{
        const ids=(await tx.getRegistrations()).map(r=>r.editionId).filter(id=>!customEventIdFromRegistrationKey(id));
        return tx.withEditionMutation(["website",...new Set(ids)], async source => {
        const previous=(await publishedSite(source)).venue;
        const data = await library(source);
        if (req.body.revision !== data.revision) throw new RangeError("Configurațiile s-au schimbat. Reîncarcă pagina.");
        const old = images(data);
        const uploads = new Map<string, string>();
        function prepare(value: string) {
          if (value !== prizeGiftIcon && old.has(value)) return value;
          const png = validateCustomEventLogoData(value);
          const id = randomUUID();
          uploads.set(id, png.slice(png.indexOf(",") + 1));
          return assetPath + id;
        }
        if (input.action === "save") {
          const preset = { ...input.preset, id: input.preset.id ?? randomUUID() };
          const index = data.presets.findIndex(p => p.id === preset.id);
          if (input.preset.id && data.presets[index]?.section !== preset.section) throw new RangeError("Configurație invalidă.");
          if (preset.section === "logo") preset.value = prepare(preset.value);
          if (preset.section === "prizes") for (const [placeIndex, prize] of preset.value.entries()) {
            if (placeIndex === 1 && prize.image === prizeGiftIcon) continue;
            prize.image = prepare(prize.image);
          }
          if (index < 0) data.presets.push(preset);
          else data.presets[index] = preset;
        } else {
          const preset = data.presets.find(p => p.id === input.id);
          if (!preset) throw new RangeError("Configurație invalidă.");
          if (input.action === "select") data.selected[preset.section] = preset.id;
          else {
            if (data.selected[preset.section] === preset.id) throw new RangeError("Activează altă configurație înainte de ștergere.");
            data.presets = data.presets.filter(p => p.id !== preset.id);
          }
        }
        data.revision++;
        for (const [id, bytes] of uploads) await source.writeContent(assetKey(id), bytes);
        const published = Object.fromEntries(data.presets.filter(p => data.selected[p.section] === p.id).map(p => [p.section, p.value]));
        await source.writeContent("website-library", data);
        await source.writeContent("website", published);
        const current=(await publishedSite(source)).venue;
        if(current.name!==previous.name || current.address!==previous.address) {
          for(const id of new Set(ids)){
            const first=(await source.getRegistrations(id))[0];
            if(!first) continue;
            const {date,active}=await eventInfo(source,first);
            if(active && date && date>new Date()) await reschedule(source,id,date,previous,date);
          }
        }
        const used = images(data);
        for (const url of old) if (url.startsWith(assetPath) && !used.has(url)) await source.deleteContent(assetKey(url.slice(assetPath.length)));
        return data;
        });
      });
      await notifications.flush();
      res.json(updated);
    } catch (error) {
      if (error instanceof RangeError || error instanceof CustomEventLogoError || error instanceof z.ZodError) {
        return void res.status(400).json({ message: error instanceof RangeError ? error.message : "Verifică textele și imaginile configurației." });
      }
      next(error);
    }
  });
}
