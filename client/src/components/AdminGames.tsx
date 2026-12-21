import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { WeekView } from "@shared/puzzle-week";
import { WeeklyGames } from "./MiniGamesHub";
import AdminGameStats from "./AdminGameStats";
import countries from "@shared/countries.js";
import roCountries from "./games/ro_countries.json";
import type { WeeklyGameData } from "@/lib/weeklyGames";
import { t, useLanguage, locale } from "@/lib/i18n";

const field = "w-full min-w-0 rounded-lg border border-purple-700/60 bg-[#10051e] p-2 text-sm text-white [color-scheme:dark]";
type Api = (method: string, url: string, body?: unknown) => Promise<any>;

type Weeks = { current: number; selected: WeekView; last: number; conflicts: string[] };
export default function AdminGames({ api, selection, onWeekChange, openEdition }: {
  api: Api; selection?: number; onWeekChange: (value?: number) => void;
  openEdition: (edition: NonNullable<WeekView["edition"]>) => void;
}) {
  const language = useLanguage();
  const [previewEnglish, setPreviewEnglish] = useState(false);
  const client = useQueryClient();
  const [lang, setLang] = useState(language);
  const [stats, setStats] = useState(false);
  const weeks = useQuery<Weeks>({
    queryKey: ["admin-weeks", selection], gcTime: 0, refetchInterval: 60000, staleTime: 0, refetchOnWindowFocus: true,
    queryFn: () => api("GET", "/api/admin/game-weeks" + (selection == null ? "" : "?index=" + selection)),
  });
  const range = weeks.data?.selected;
  const index = range?.weekIndex;
  function select(value?: number) { onWeekChange(value); setStatus(""); }
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const key = ["admin-games-content", index, lang];
  const query = useQuery<WeeklyGameData & WeekView>({
    queryKey: key, enabled: index != null, gcTime: 0,
    queryFn: () => api("GET", `/api/admin/games/${index}?language=${lang}`),
    refetchOnWindowFocus: false, staleTime: 0,
  });
  const game = query.data;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!game || saving) return;
    const values = new FormData(event.currentTarget);
    const get = (name: string) => String(values.get(name));
    const input = {
      wordleWord: get("word"), globleTarget: get("country"),
      targetPuzzle: { numbers: values.getAll("numbers").map(Number), target: Number(get("target")), hint: get("hint") },
      timelineEvents: game.timelineEvents.map((_, i) => ({ content: get("event"+i), year: Number(get("year"+i)) })),
      connectionsGroups: game.connectionsGroups.map((_, i) => ({ category: get("category"+i), items: values.getAll("items"+i) })),
    };
    setSaving(true); setStatus("");
    try {
      await api("PUT", `/api/admin/games/${index}?language=${lang}`, input);
      await client.invalidateQueries({ queryKey: key });
      if (lang === "ro") await client.invalidateQueries({ queryKey: ["games-content", index] });
      setStatus(t("Jocuri salvate"));
    } catch (error: any) { setStatus(t(error.message)); }
    finally { setSaving(false); }
  }
  if (weeks.isError) return <button onClick={() => weeks.refetch()}>{t("Reîncearcă")}</button>;
  if (!weeks.data || !range || index == null) return <p>{t("Se încarcă…")}</p>;
  const { current, last, conflicts } = weeks.data;
  const button = "rounded-lg border border-purple-700 px-3 py-2 hover:bg-purple-900 disabled:opacity-40";
  const active = "rounded-lg bg-amber-400 px-4 py-2 font-semibold text-purple-950";
  const edition = range.edition;
  return <div className="space-y-4 text-sm text-purple-200">
    <h2 className="text-xl font-bold text-white">{t("Jocuri săptămânale")}</h2>
    <div className="flex flex-wrap items-end gap-2">
      <button className={button} aria-label={t("Săptămâna anterioară")} disabled={saving || !index} onClick={() => select(index-1)}>←</button>
      <label className="min-w-0 flex-1">{t("Săptămâna jocurilor")}
        <select className={field} disabled={saving} value={index} onChange={event => select(Number(event.target.value))}>
          {Array.from({ length: Math.max(last,index) + 1 }, (_,i) =>
            <option key={i} value={i}>{t("Săptămâna")} {i}{i === current ? " · " + t("Acum") : ""}</option>)}
        </select>
      </label>
      <button className={button} aria-label={t("Săptămâna următoare")} disabled={saving || index >= last} onClick={() => select(index+1)}>→</button>
      <button className={button} disabled={saving} onClick={() => { select(); void weeks.refetch(); }}>{t("Săptămâna curentă")}</button>
    </div>
    <div className="space-y-1 rounded-xl bg-purple-950/60 p-4">
      <p className="font-semibold text-white">{[range.startDate, range.endDate].map(date => new Date(date).toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", dateStyle: "long" })).join(" – ")}</p>
      <p>{t("Resetare (ora României)")} · {new Date(range.nextResetAt).toLocaleString(locale(), { timeZone: "Europe/Bucharest", dateStyle: "full", timeStyle: "short", hourCycle: "h23" })}</p>
      {edition ? <button className="text-amber-300 underline" onClick={() => openEdition(edition)}>
        {t("Sezonul")} {edition.seasonNumber} · {t("Ediția")} {edition.editionNumber} ↗</button> : <p>{t("Antrenament · fără ediție")}</p>}
      {range.conflict && <p role="alert" className="text-amber-300">{t("Verifică legăturile edițiilor")} · {conflicts.join(", ")}</p>}
    </div>
    <div className="flex flex-wrap gap-2" role="tablist">
      {[false,true].map(value => <button key={String(value)} role="tab" disabled={saving} aria-selected={value === stats}
        onClick={() => setStats(value)} className={value === stats ? active : button}>{t(value ? "Statistici" : "Jocuri")}</button>)}
    </div>
    {stats && <AdminGameStats api={api} index={index} />}
    <div hidden={stats} className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2 items-end">
      <label>{t("Limba jocurilor")}<select disabled={saving} className={field} value={lang} onChange={e => { setPreviewEnglish(false); setLang(e.target.value as "ro" | "en"); setStatus(""); }}>
        <option value="ro">Română</option><option value="en">English</option>
      </select></label>
      <button disabled={saving || !game} className={button} onClick={() => {
        if (lang === "en") { setPreviewEnglish(value => !value); return; }
        sessionStorage.setItem("admin_preview_week", String(index));
        window.location.href = "/#games";
      }}>{t("Previzualizează jocurile")} ↗</button>
    </div>
    {previewEnglish && game?.language === "en" && !stats && <WeeklyGames
      key={index} weeklyData={game} weekIndex={index} isPreview nearGames analytics={false}
      closePreview={() => setPreviewEnglish(false)} />}
    {query.isError && <button onClick={() => query.refetch()}>{t("Reîncearcă")}</button>}
    {query.isLoading && t("Se încarcă…")}
    {game && <form key={index + lang + query.dataUpdatedAt} onSubmit={save} className="space-y-4">
      <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label>Wordle · {t("5 litere fără diacritice")}<input className={field} name="word" required pattern="[a-zA-Z]{5}" maxLength={5} defaultValue={game.wordleWord} /></label>
        <label>{t("Ghicește țara secretă")}<select name="country" className={field} defaultValue={game.globleTarget}>
          {Object.entries(countries).map(([code, name]) => <option key={code} value={code}>{lang === "ro" ? (roCountries as Record<string,string>)[code] ?? name : name} ({code})</option>)}
        </select></label>
        <label>{t("Ținta")}<input type="number" min={0} max={1000} required name="target" defaultValue={game.targetPuzzle.target} className={field} /></label>
        <div>{t("Numere")}<div className="flex gap-2">{game.targetPuzzle.numbers.map((value,i) => <input key={i} aria-label={t("Numărul {0}", [i+1])} className={field} name="numbers" type="number" min={1} max={1000} required defaultValue={value} />)}</div></div>
        <label className="sm:col-span-2">{t("Indiciu")}<input className={field} maxLength={400} name="hint" defaultValue={game.targetPuzzle.hint} /></label>
      </fieldset>
      <fieldset disabled={saving} className="space-y-2">
        <legend className="text-amber-300">{t("3. Cronologie")}</legend>
        {game.timelineEvents.map((item,i) => <div key={i} className="grid grid-cols-[1fr_6rem] gap-2">
          <input required maxLength={120} className={field} aria-label={t("Eveniment") + " " + (i+1)} name={"event"+i} defaultValue={item.content} />
          <input required type="number" className={field} aria-label={t("An") + " " + (i+1)} name={"year"+i} defaultValue={item.year} />
        </div>)}
      </fieldset>
      <fieldset disabled={saving} className="space-y-3">
        <legend className="text-amber-300">{t("4. Conexiuni")}</legend>
        {game.connectionsGroups.map((group,i) => <div key={i} className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <input required maxLength={120} className={field+" col-span-2"} aria-label={t("Categorie") + " " + (i+1)} name={"category"+i} defaultValue={group.category} />
          {group.items.map((word,j) => <input key={j} required maxLength={120} className={field} name={"items"+i} aria-label={t("Cuvânt") + " " + (i+1) + "." + (j+1)} defaultValue={word} />)}
        </div>)}
      </fieldset>
      <button disabled={saving || query.isFetching} className="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-purple-950 disabled:opacity-50">{t("Salvează jocurile")}</button>
    </form>}
    <p role="status">{status}</p>
    </div>
  </div>;
}
