import { createHmac, randomBytes } from "node:crypto";
import { databaseSessionSecret } from "./db.js";
import { acquisitionName, isCompletedSource } from "./acquisition-identity.js";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { publicSourceIds, sourceDetailsLimit, type Source, type AcquisitionReport } from "../shared/acquisition.js";
import type { Registration } from "../shared/schema.js";
import { rateLimit, safeEqual } from "./security.js";
import { storage, type IStorage } from "./storage.js";
import { acquisitionReport } from "./acquisition-report.js";

const memorySecret = randomBytes(32);
function digest(...values: unknown[]) {
  return createHmac("sha256", databaseSessionSecret ?? memorySecret)
    .update(JSON.stringify(values)).digest("base64url");
}

// A receipt authorizes a particular successful booking, never an arbitrary name.
function identity(row: Registration) {
  return digest("acquisition-name-v1", row.editionId, acquisitionName(row.teamName));
}
function receipt(row: Registration) {
  const expiry = Date.now() + 60 * 60 * 1000;
  const key = identity(row);
  return [expiry, key, digest("confirmation-v1", row.id, expiry, key)].join(".");
}

async function completedAnswer(source: IStorage, name: string) {
  return (await source.getAcquisitions(name)).find(row => isCompletedSource(row.source));
}

async function resolveAnswer(source: IStorage, row: Registration, choice?: Source) {
  const normalizedName = acquisitionName(row.teamName);
  let prior = await completedAnswer(source, normalizedName);
  if (!prior && choice) {
    const inserted = await source.addAcquisition({
      registrationId: row.id, editionId: row.editionId, teamName: row.teamName, normalizedName,
      source: choice, referrer: null, sourceDetails: null, answeredAt: new Date(),
    });
    if (inserted) return { canRefer: choice === "team", canDescribe: choice === "other" };
    // A competing insert may have won. Only acknowledge a committed response.
    prior = await completedAnswer(source, normalizedName);
  }
  if (!prior) return null;
  const original = prior.registrationId === row.id;
  return {
    canRefer: original && prior.source === "team" && !prior.referrer,
    canDescribe: original && prior.source === "other" && !prior.sourceDetails,
  };
}

export async function confirmationContext(row: Registration, source: IStorage = storage) {
  // A failed read is not evidence that the team has answered. Writes still
  // check the stored answer and the unique name constraint before accepting.
  let askSource = true;
  try {
    askSource = !await completedAnswer(source, acquisitionName(row.teamName));
  } catch { console.warn("Acquisition lookup unavailable"); }
  return { receipt: receipt(row), askSource };
}

const answer = z.object({ source: z.enum(publicSourceIds) }).strict();
const referral = z.object({ referrer: z.string().trim().min(1).max(100).regex(/^[^\x00-\x1f]+$/) }).strict();

const details = z.object({
  sourceDetails: z.string().trim().min(1).max(sourceDetailsLimit)
    .regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]+$/u)
    .transform(value => value.replace(/\s+/gu, " ")),
}).strict();

export function registerAcquisition(app: Express, checkAuth: RequestHandler) {
  const path = "/api/registrations/:id/confirmation";
  app.use(path, rateLimit(120), (req, res, next) => {
    const [expiry, key, signature] = (req.get("X-Registration-Receipt") ?? "").split(".");
    if (!(Number(expiry) > Date.now()) || !signature ||
        !safeEqual(signature, digest("confirmation-v1", req.params.id, Number(expiry), key))) {
      return void res.status(403).json({ message: "Confirmare invalidă sau expirată." });
    }
    res.locals.identity = key;
    next();
  });
  app.get(path, async (req, res) => {
    try {
      const row = await storage.getRegistration(req.params.id);
      res.json({ status: row?.status ?? "CANCELLED" });
    } catch { res.status(503).json({ message: "Stare indisponibilă." }); }
  });
  app.post(path, rateLimit(40), async (req, res) => {
    const input = z.union([answer, referral, details]).safeParse(req.body);
    if (!input.success) return void res.status(400).json({ message: "Răspuns invalid." });
    try {
      const result = await storage.withEditionMutation("acquisition:" + res.locals.identity, async locked => {
        const row = await locked.getRegistration(req.params.id);
        if (!row || identity(row) !== res.locals.identity) return null;
        if ("source" in input.data) return resolveAnswer(locked, row, input.data.source);
        // Only the original registration can fill the matching field, once.
        const existing = await resolveAnswer(locked, row);
        if ("referrer" in input.data && existing?.canRefer) {
          await locked.attachReferrer(row.id, input.data.referrer);
        } else if ("sourceDetails" in input.data && existing?.canDescribe) {
          await locked.attachSourceDetails(row.id, input.data.sourceDetails);
        } else return null;
        return { canRefer: false, canDescribe: false };
      });
      if (!result) return void res.status(409).json({ message: "Răspuns indisponibil." });
      res.json({ saved: true, ...result });
    } catch { res.status(503).json({ message: "Răspunsul nu a putut fi salvat." }); }
  });

  app.get("/api/admin/acquisition", checkAuth, async (req, res) => {
    try {
      const report: AcquisitionReport = await acquisitionReport(storage, String(req.query.season ?? ""), String(req.query.edition ?? ""));
      res.json(report);
    } catch { res.status(503).json({ message: "Sursele de înscriere nu au putut fi încărcate." }); }
  });
}
