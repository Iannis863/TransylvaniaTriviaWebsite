import type { IStorage } from "./storage.js";
import type { EmailCopy } from "./email.js";
import { clock } from "./email.js";

export async function emailCopy(source: IStorage, kind: string, language: string | null | undefined,
  person: { name?: string; teamName?: string; isCaptain?: boolean; venueName?: string; eventDate?: Date }, raw?: EmailCopy) {
  const copy = raw ?? await source.readContent<EmailCopy>(`email:${language ?? "ro"}:${kind}:${person.isCaptain === false}`);
  if (!copy) return;
  const fields: Record<string, string | undefined> = {
    name: person.name, team: person.teamName, venue: person.venueName,
    arrival: person.eventDate && clock(new Date(+person.eventDate - 900000)), start: person.eventDate && clock(person.eventDate)
  };
  const expand = (value: string) => value.replace(/\{(name|team|venue|arrival|start)\}/g, (_, key) => fields[key] ?? "");
  return { subject: expand(copy.subject).replace(/[\r\n]/g, " "), message: expand(copy.message) };
}
