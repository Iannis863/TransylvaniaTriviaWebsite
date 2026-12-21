import { useSyncExternalStore } from "react";
import english from "./locales/en.json";
export type Language = "ro" | "en";
export const publicMultilingual = import.meta.env?.VITE_PUBLIC_MULTILINGUAL === "true";
const canSwitchLanguage = () => publicMultilingual || typeof window === "undefined" || /^\/admin\/?$/i.test(window.location.pathname);
let language: Language = "ro";
const listeners = new Set<() => void>();
export const getLanguage = (): Language => canSwitchLanguage() ? language : "ro";
export const locale = () => getLanguage() === "ro" ? "ro-RO" : "en-GB";
export function setLanguage(next: Language) {
  if (!canSwitchLanguage() || next === language) return;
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
  const copy = getLanguage() === "en" ? (english as Record<string, string>)[key] ?? key : key;
  return copy.replace(/\{(\d+)\}/g, (match, index) => index < values.length ? String(values[index]) : match);
}
