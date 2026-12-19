import type { IStorage } from "./storage.js";
import type { EmailCopy } from "./email.js";

export async function emailCopy(source: IStorage, kind: string, language: string | null | undefined,
  person: { name?: string; teamName?: string; isCaptain?: boolean }, raw?: EmailCopy) {
  const copy = raw ?? await source.readContent<EmailCopy>(`email:${language ?? "ro"}:${kind}:${person.isCaptain === false}`);
  if (!copy) return;
  const expand = (value: string) => value.replace(/\{(name|team)\}/g, (_, field) => (field === "name" ? person.name : person.teamName) ?? "");
  return { subject: expand(copy.subject).replace(/[\r\n]/g, " "), message: expand(copy.message) };
}
