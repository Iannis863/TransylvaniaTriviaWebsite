import { useSyncExternalStore } from "react";
import english from "./locales/en.json";
export type Language = "ro" | "en";
let language: Language = "ro";
const listeners = new Set<() => void>();
export const getLanguage = () => language;
export const locale = () => language === "ro" ? "ro-RO" : "en-GB";
export function setLanguage(next: Language) {
  if (next === language) return;
  language = next;
  document.documentElement.lang = next;
  document.title = next === "ro" ? "Transilvania Trivia — Quiz săptămânal" : "Transilvania Trivia — Weekly quiz";
  listeners.forEach(notify => notify());
}
export function useLanguage() {
  return useSyncExternalStore(callback => { listeners.add(callback); return () => listeners.delete(callback); }, getLanguage, () => "ro" as Language);
}
/** Translate authored copy only. User names, team names and submitted content stay untouched. */
export function t(key: string, values: readonly unknown[] = []): string {
  const copy = language === "en" ? (english as Record<string, string>)[key] ?? key : key;
  return copy.replace(/\{(\d+)\}/g, (match, index) => index < values.length ? String(values[index]) : match);
}
