import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { EMAIL_WEBSITE_URL } from "../shared/email-brand.js";
import type { Registration } from "../shared/schema.js";
import { databaseSessionSecret } from "./db.js";
import type { IStorage } from "./storage.js";
import { cutoff, eventInfo, getRegistrationRecipients } from "./booking-mail.js";

const localKey = randomBytes(32);
const digest = (token: string) => createHash("sha256").update(token).digest();
export const accessKey = (id: string) => "booking-access:" + id;

// Domain-separated and deterministic for retries. No bearer value is stored.
async function credential(source: IStorage, r: Registration, email: string) {
  const leader = r.teamId ? (await source.getTeam(r.teamId))?.leaderId : null;
  if (r.teamId && !leader) return;
  const mac = createHmac("sha256", databaseSessionSecret ?? localKey)
    .update(JSON.stringify(["booking-v1", r.id, r.accessEpoch, leader, email])).digest("base64url");
  return r.id + "." + mac;
}
export async function managementUrl(source: IStorage, r: Registration, email: string, now: Date) {
  const info = await eventInfo(source, r);
  if (!info.active || !info.date || now >= cutoff(info.date)) return;
  const owner = (await getRegistrationRecipients(r, source)).find(p => p.isCaptain);
  if (!owner || owner.email !== email) return;
  const token = await credential(source, r, email);
  if (!token) return;
  // Never let an older retry overwrite a newer owner's verifier.
  return source.withEditionMutation(r.editionId, async tx => {
    const current = await tx.getRegistration(r.id);
    if (!current || current.accessEpoch !== r.accessEpoch) return;
    await tx.writeContent(accessKey(r.id), digest(token).toString("hex"));
    return EMAIL_WEBSITE_URL + "/api/rezervare#" + token;
  });
}
export async function authorizeBooking(source: IStorage, token: string, now: Date) {
  if (!/^[a-f0-9-]{36}\.[a-zA-Z0-9_-]{43}$/.test(token)) return;
  const id = token.split(".")[0];
  const verifier = await source.readContent<string>(accessKey(id));
  if (!verifier || !timingSafeEqual(Buffer.from(verifier, "hex"), digest(token))) return;
  const r = await source.getRegistration(id);
  if (!r) return;
  const owner = (await getRegistrationRecipients(r, source)).find(p => p.isCaptain);
  if (!owner || await credential(source, r, owner.email) !== token) return;
  const info = await eventInfo(source, r);
  if (!info.active || !info.date || +now >= +info.date + 86400000) return;
  return { r, date: info.date, venue: info.venue, event: info.event };
}
