export const artwork = {
  Logo: "Original",
  festive: "Crăciun · varianta veche",
  valentines: "Valentine’s Day",
  paste: "Paște",
  halloween: "Halloween",
  "ziua-nationala": "Ziua Națională",
  craciun: "Crăciun cu zăpadă",
  finala: "Finală",
};
export type Asset = keyof typeof artwork;
export const logoUrl = (id: Asset) => (id === "festive" ? "/logo-christmas.webp?v=1" : "/logos/" + id + ".webp?v=2");
export interface LogoWindow {
  asset: Asset;
  start: string;
  end: string;
  annual: boolean;
  enabled: boolean;
}
export interface LogoSettings {
  revision: number;
  transition: boolean;
  windows: LogoWindow[];
  finale: { enabled: boolean; asset: Asset; editions: Record<string, string> };
  override: { asset: Asset; until: string } | null;
}
export const initialLogos: LogoSettings = {
  revision: 0, transition: true, override: null,
  finale: { enabled: true, asset: "finala", editions: {} },
  windows: [
    { asset: "valentines", start: "2027-02-09", end: "2027-02-15", annual: true, enabled: true },
    { asset: "paste", start: "2027-04-26", end: "2027-05-04", annual: false, enabled: true },
    { asset: "halloween", start: "2027-10-25", end: "2027-11-01", annual: true, enabled: true },
    { asset: "ziua-nationala", start: "2027-11-29", end: "2027-12-02", annual: true, enabled: true },
    { asset: "craciun", start: "2027-12-15", end: "2028-01-02", annual: true, enabled: true },
  ],
};
export interface LogoChoice { src: string; label: string; reason: string }
export interface LogoStatus {
  now: number;
  current: LogoChoice;
  next?: LogoChoice & { at: number };
  warnings: string[];
}
export interface LogoPanel extends LogoStatus {
  settings: LogoSettings;
  seasons: { number: number; editions: { id: string; label: string }[] }[];
}
