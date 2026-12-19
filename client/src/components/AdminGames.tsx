import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRealCurrentWeekIndex, getWeekDateRange } from "@shared/puzzle-week";
import { bucharestDateKey } from "@shared/event-time";
import countries from "@shared/countries.json";
import roCountries from "./games/ro_countries.json";
import type { WeeklyGameData } from "@/lib/weeklyGames";
import { t, useLanguage, locale } from "@/lib/i18n";

const field = "w-full min-w-0 rounded-lg border border-purple-700/60 bg-[#10051e] p-2 text-sm text-white [color-scheme:dark]";
type Api = (method: string, url: string, body?: unknown) => Promise<any>;

export default function AdminGames({ api, onWeekChange }: { api: Api; onWeekChange: (value: string) => void }) {
  const language = useLanguage();
  const client = useQueryClient();
  const [lang, setLang] = useState(language);
  const [index, setIndex] = useState(() => getRealCurrentWeekIndex());
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const range = getWeekDateRange(index);
  const key = ["games-content", index, lang];
  const query = useQuery<WeeklyGameData>({
    queryKey: key,
    queryFn: () => api("GET", `/api/puzzles/content/${index}?language=${lang}`),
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
      setStatus(t("Jocuri salvate"));
    } catch (error: any) { setStatus(t(error.message)); }
    finally { setSaving(false); }
  }
  return <div className="mb-8 space-y-4 border-b border-purple-800/50 pb-6 text-sm text-purple-200">
    <h2 className="text-xl font-bold text-white">{t("Jocuri săptămânale")}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label>{t("Săptămâna jocurilor")} · #{index}
        <input type="date" disabled={saving} className={field} min="2026-09-02" max="2100-12-31" value={bucharestDateKey(range.startDate)}
          onChange={e => { if (e.target.value && e.target.validity.valid) { const next = getRealCurrentWeekIndex(new Date(e.target.value+"T12:00Z")); setIndex(next); onWeekChange(String(next)); setStatus(""); } }} />
      </label>
      <label>{t("Limba jocurilor")}<select disabled={saving} className={field} value={lang} onChange={e => { setLang(e.target.value as "ro" | "en"); setStatus(""); }}>
        <option value="ro">Română</option><option value="en">English</option>
      </select></label>
    </div>
    <p>{[range.startDate, range.endDate].map(date => date.toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", dateStyle: "long" })).join(" – ")}</p>
    {query.isError && <button onClick={() => query.refetch()}>{t("Reîncearcă")}</button>}
    {query.isLoading && t("Se încarcă…")}
    {game && <form key={index + lang + query.dataUpdatedAt} onSubmit={save} className="space-y-4">
      <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label>Wordle · {t("5 litere fără diacritice")}<input className={field} name="word" required pattern="[a-zA-Z]{5}" maxLength={5} defaultValue={game.wordleWord} /></label>
        <label>{t("Ghicește țara secretă")}<select name="country" className={field} defaultValue={game.globleTarget}>
          {Object.entries(countries).map(([code, name]) => <option key={code} value={code}>{language === "ro" ? (roCountries as Record<string,string>)[code] ?? name : name} ({code})</option>)}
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
  </div>;
}
