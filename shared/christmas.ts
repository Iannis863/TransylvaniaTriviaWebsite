import { z } from "zod";
import { EVENT_TIME_ZONE } from "./event-time.js";

export const opens = Date.parse("2026-12-23T17:50:00+02:00");
export const cutoff = Date.parse("2026-12-26T00:00:00+02:00");
export const day = 86_400_000;
export const version = "2026-12-23-v3";
export const consent =
  "Dacă voi câștiga, sunt de acord ca Transilvania Trivia să publice numele meu complet de utilizator alături de estimare, pe site și în anunțurile de pe Instagram, TikTok și Facebook.";
export const declaration =
  "Am citit și accept regulamentul concursului. Confirm că am împlinit 18 ani, îndeplinesc condițiile de participare, contul îmi aparține și particip o singură dată.";
export const award = "O intrare individuală gratuită (10 lei)";
export const editions = ["2027-01-05", "2027-01-12", "2027-01-19", "2027-01-26"];
export const platforms = ["instagram", "tiktok", "facebook"] as const;
export type Platform = (typeof platforms)[number];
export const names = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", unknown: "Necunoscută" };
export function source(value: unknown): Platform | "unknown" {
  return platforms.find((p) => p === value) ?? "unknown";
}
export const stamp = (time?: number) =>
  time
    ? new Date(time).toLocaleString("ro-RO", { timeZone: EVENT_TIME_ZONE, dateStyle: "medium", timeStyle: "medium" })
    : "—";

export const positive = z
  .string()
  .regex(/^[0-9]{1,32}$/)
  .refine((s) => /[1-9]/.test(s))
  .transform((s) => s.replace(/^0+/, ""));
export function identity(platform: Platform, input: string) {
  const handle = input.trim().replace(/^@/, "");
  const valid =
    platform === "facebook"
      ? /^[a-z\d.]{1,100}$/i
      : platform === "instagram"
        ? /^[a-z\d_.]{1,30}$/i
        : /^[a-z\d_.]{1,24}$/i;
  if (
    !valid.test(handle) ||
    handle.startsWith(".") ||
    handle.endsWith(".") ||
    handle.includes("..") ||
    /^(www\.|(?:instagram|tiktok|facebook)\.com$)/i.test(handle)
  )
    return null;
  const lower = handle.toLowerCase();
  return { handle, canonical: platform === "facebook" ? lower.replaceAll(".", "") : lower };
}
export const submission = z
  .object({
    receipt: z.string().uuid(),
    platform: z.enum(platforms),
    handle: z.string().max(128),
    estimate: positive,
    accepted: z.literal(true),
    optIn: z.boolean(),
    version: z.literal(version),
    source: z.string().max(64).optional().transform(source),
  })
  .strict()
  .refine((e) => identity(e.platform, e.handle) !== null, { path: ["handle"] });

export type Phase = "disabled" | "scheduled" | "open" | "closed" | "provisional" | "final" | "archived";
export type Winner = {
  platform: Platform;
  handle: string;
  estimate: string;
  published: number;
  deadline: number;
  place: number;
  award: string;
};
export type PublicStatus = {
  now: number;
  phase: Phase;
  incident?: string;
  count?: number;
  reference?: string;
  updated?: number;
  final?: number;
  winners?: Winner[];
};
export type Ticket = {
  team: string;
  edition: string;
  transfer: boolean;
  fallback?: string;
  redeemed?: number;
  expired?: number;
};
export type Review = {
  published?: number;
  contacted?: number;
  initiated?: number;
  verified?: number;
  reconfirmed?: number;
  withdrawn?: number;
  appeal?: number;
  replyBy?: number;
  rejected?: number;
  ticket?: Ticket;
};
export type Entry = {
  id: string;
  at: number;
  platform: Platform;
  handle: string;
  canonical: string;
  estimate: string;
  source: Platform | "unknown";
  optIn: boolean;
  excluded: boolean;
  review: Review;
  version: string;
  notice: string;
  accepted: number;
  chosen: number;
};
export type Pending = {
  id: string;
  platform: Platform;
  handle: string;
  ticket?: Ticket;
  appeal?: number;
  replyBy?: number;
  estimate?: string;
};
export type Totals = {
  received: number;
  valid: number;
  platform: Record<Platform | "unknown", number>;
  source: Record<Platform | "unknown", number>;
};
export type Audit = { at: number; action: string; id?: string; reason?: string; detail?: string };
export type State = {
  enabled?: boolean;
  paused?: boolean;
  incident?: string;
  updated?: number;
  final?: number;
  archived?: number;
  removal?: boolean;
  removed?: number;
  cleanup?: number;
  purged?: number;
  totals?: Totals;
  revision?: number;
  holdUntil?: number;
};
export type Dashboard = {
  db: boolean;
  frozen: boolean;
  phase: Phase;
  now: number;
  state: State;
  totals: Totals;
  entries: Entry[];
  ranking: string[];
  audit: Audit[];
  pending: Pending[];
  results: PublicStatus;
};
