import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { t, locale } from "@/lib/i18n";
import { leaderboardNameKey, type LeaderboardIdentity, type LeaderboardLinkReview } from "@shared/leaderboard";


type AdminApi = (method: string, path: string, body?: unknown) => Promise<any>;
interface AdminData {
  identities: LeaderboardIdentity[];
  aliases: Record<string, string>;
  teams: { id: string; name: string }[];
  seasons: { name?: string; years: string; id: string; startYear: number; number: number; updatedAt: string; editions: number[] }[];
}
interface Preview {
  teams: number; editions: number[]; totalWarnings: number; autoLinked: number;
  rows: { name: string; scores: Record<string, number>; total: number }[];
}
export default function AdminLeaderboard({ api, password, selected }: { api: AdminApi; password: string; selected: { startYear: number; number: number } }) {
  const { startYear: year, number: season } = selected;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [data, setData] = useState<AdminData | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savingLink, setSavingLink] = useState<string | null>(null);
  const [change, setChange] = useState<{ identity: LeaderboardIdentity; value: string; review?: LeaderboardLinkReview }>();
  const active = useRef(true);
  const request = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const load = useCallback(async () => {
    const version = ++request.current;
    setLoading(true);
    try {
      const next = await api("GET", "/api/admin/leaderboard");
      if (active.current && version === request.current) { setData(next); setError(""); }
    } catch (error: any) { if (active.current && version === request.current) setError(error.message); }
    finally { if (active.current && version === request.current) setLoading(false); }
  }, [api]);
  useEffect(() => { active.current = true; void load(); return () => { active.current = false; ++request.current; }; }, [load]);
  const upload = async (publish: boolean) => {
    if (!file || busy || (publish && !preview)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/admin/leaderboard/import?year=${year}&season=${season}${publish ? "" : "&preview=1"}`, {
        method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Admin-Password": password }, body: file,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || t("Clasamentul nu a putut fi salvat."));
      if (!active.current) return;
      if (publish) {
        setPreview(null); setFile(null); if (fileInput.current) fileInput.current.value = "";
        await load();
        await queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
        if (active.current) setMessage(t("Clasament publicat: {0} echipe, {1} ediții actualizate.", [result.teams, result.editions.length]));
      } else setPreview(result);
    } catch (error: any) { if (active.current) setError(error.message); }
    finally { if (active.current) setBusy(false); }
  };
  const link = async (identity: LeaderboardIdentity, value: string, token?: string) => {
    if (savingLink) return;
    setSavingLink(identity.id); setError(""); setMessage("");
    setChange({ identity, value });
    try {
      const aliasId = value.startsWith("alias:") ? value.slice(6) : null;
      const path = `/api/admin/leaderboard/teams/${identity.id}`;
      const review = await api("PATCH", token ? path : path + "?preview=1", { teamId: aliasId ? null : value || null, aliasId, token });
      if (!active.current) return;
      if (!token) {
        setChange({ identity, value, review });
        return;
      }
      setChange(undefined);
      setPreview(null);
      await load();
      await queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      if (active.current) setMessage(t("Asociere salvată."));
    } catch (error: any) { if (active.current) setError(error.message); }
    finally { if (active.current) setSavingLink(null); }
  };
  const association = (item: LeaderboardIdentity) => data?.aliases[item.id] ? "alias:" + data.aliases[item.id] : item.teamId ?? "";
  const identities = data?.identities.slice().sort((a,b) => a.name.localeCompare(b.name, locale())) ?? [];
  const teams = data?.teams.slice().sort((a,b) => a.name.localeCompare(b.name, locale())) ?? [];
  const counts = new Map<string, number>();
  for (const team of teams) {
    const key = leaderboardNameKey(team.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const labels = new Map<string, string>();
  for (const team of teams) {
    const ambiguous = counts.get(leaderboardNameKey(team.name))! > 1;
    labels.set(team.id, ambiguous ? team.name + " · " + team.id : team.name);
  }
  for (const item of identities) labels.set("alias:" + item.id, item.name + " · Excel");
  const inputClass = "w-full rounded-lg border border-purple-700/50 bg-[#0c0317] px-3 py-2 text-sm text-purple-100 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50";
  const format = (units: number) => (units / 100).toLocaleString(locale(), { maximumFractionDigits: 2 });
  return <div className="mx-auto max-w-5xl space-y-8">
    <div>
      <h2 className="text-xl font-bold text-white">{t("Administrare clasament")}</h2>
      <p className="mt-2 text-sm text-purple-300/80">{t("Încarcă Excel-ul sezonului: Numele echipei, Ediția 1, Ediția 2… și Scor Final. Celulele goale înseamnă fără participare; zero este un scor valid.")}</p>
      <p className="mt-2 text-sm text-purple-300/80">{t("Edițiile din fișier înlocuiesc rezultatele publicate pentru acele ediții. Edițiile absente și celelalte sezoane se păstrează. Numele identice sunt asociate automat la primul import.")}</p>
    </div>
    <div className="rounded-xl border border-purple-800/40 bg-[#120622] p-5">
      <label htmlFor="leaderboard-file" className="mb-1 mt-4 block text-xs text-purple-300">{t("Fișier Excel (.xlsx, maximum 2 MB)")}</label>
      <input ref={fileInput} id="leaderboard-file" type="file" accept=".xlsx" disabled={busy} className={`${inputClass} file:mr-3 file:rounded file:border-0 file:bg-purple-800 file:px-3 file:py-1 file:text-purple-100`} onChange={event => {
        const selected = event.target.files?.[0] ?? null;
        setPreview(null); setMessage(""); setError("");
        if (selected && (!/\.xlsx$/i.test(selected.name) || selected.size > 2 * 1024 * 1024)) { setError(t("Încarcă un fișier .xlsx de maximum 2 MB.")); setFile(null); }
        else setFile(selected);
      }} />
      <button onClick={() => void upload(false)} disabled={!file || busy || !!change} className="mt-4 rounded-lg border border-amber-400/50 px-4 py-2 text-sm text-amber-300 disabled:opacity-40">{busy ? t("Se încarcă…") : t("Previzualizează importul")}</button>
      {preview && <div className="mt-6 border-t border-purple-800/50 pt-5">
        <h3 className="font-semibold text-white">{t("Previzualizare: {0} echipe · ediții {1}", [preview.teams, preview.editions.join(", ")])}</h3>
        <p className="mt-2 text-sm text-purple-200">{t("Totalurile sunt calculate din punctele edițiilor. Asocieri automate noi: {0}.", [preview.autoLinked])}</p>
        {!!preview.totalWarnings && <p role="status" className="mt-2 text-sm text-amber-200">{t("{0} totaluri din Excel diferă de suma edițiilor. Se va folosi suma calculată.", [preview.totalWarnings])}</p>}
        <div className="mt-4 max-h-80 overflow-auto" tabIndex={0} role="region" aria-label={t("Previzualizare clasament")}><table className="w-full text-left text-sm">
          <thead className="text-purple-300"><tr><th className="py-2 pr-4">{t("Echipă")}</th>{preview.editions.map(number => <th className="whitespace-nowrap px-3 text-right" key={number}>{t("Ediția {0}", [number])}</th>)}<th className="px-3 text-right">{t("Total")}</th></tr></thead>
          <tbody>{preview.rows.map(row => <tr key={row.name} className="border-t border-purple-800/30"><td className="py-2 pr-4 text-white">{row.name}</td>{preview.editions.map(number => <td className="px-3 text-right text-purple-200" key={number}>{row.scores[number] === undefined ? "—" : format(row.scores[number])}</td>)}<td className="px-3 text-right text-amber-300">{format(row.total)}</td></tr>)}</tbody>
        </table></div>
        <button onClick={() => void upload(true)} disabled={busy || !!change} className="mt-4 rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-purple-950 disabled:opacity-40">{t("Publică acest clasament")}</button>
      </div>}
    </div>
    {error && !change && <p role="alert" className="text-sm text-red-300">{t(error)}</p>}
    {message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
    <div>
      <div className="mb-3 flex items-center justify-between gap-3"><h3 className="font-semibold text-white">{t("Istoric publicat")}</h3><button className="text-sm text-amber-300 disabled:opacity-40" disabled={busy || loading || !!change} onClick={() => void load()}>{t("Reîncarcă")}</button></div>
      {loading && <p role="status" className="text-sm text-purple-300">{t("Se încarcă…")}</p>}
      {data?.seasons.slice().sort((a, b) => b.startYear - a.startYear || b.number - a.number).map(item => <p key={item.id} className="mb-2 text-sm text-purple-200">{item.name || t("Sezonul") + " " + item.number} · {item.years} — {t("Ediții: {0}", [item.editions.join(", ")])} · {new Date(item.updatedAt).toLocaleString(locale(), { timeZone: "Europe/Bucharest" })}</p>)}
      {data && !data.seasons.length && <p className="text-sm text-purple-300">{t("Nu există încă rezultate publicate.")}</p>}
    </div>
    <div>
      <h3 className="mb-2 font-semibold text-white">{t("Asociază echipele din clasament")}</h3>
      <p className="mb-4 text-sm text-purple-300/80">{t("Pentru o redenumire, asociază numele vechi cu echipa de pe site sau cu numele actual din Excel. Poți reveni la „Fără asociere”. Nu se modifică fișierul, conturile sau membrii echipelor.")}</p>
      <div className="divide-y divide-purple-800/30">{identities.map(identity => {
        const current = association(identity);
        const editing = change?.identity.id === identity.id;
        const review = editing && change?.review;
        return <div key={identity.id} className="grid items-center gap-2 py-3 sm:grid-cols-2">
          <label htmlFor={`leaderboard-link-${identity.id}`} className="[overflow-wrap:anywhere] text-sm text-white">{identity.name}</label>
          {!editing ? <button className={inputClass + " text-left [overflow-wrap:anywhere]"} disabled={busy || loading || !!change}
            aria-label={t("Modifică asocierea pentru {0}", [identity.name])}
            onClick={() => { setError(""); setMessage(""); setChange({identity, value: current}); }}>
            <span className="float-right text-amber-300">{t("Modifică")}</span>{labels.get(current) ?? t("Fără asociere")}
          </button> : <>
            <select id={`leaderboard-link-${identity.id}`} value={change.value} disabled={!!savingLink} className={inputClass}
              onChange={event => {
                const value = event.target.value;
                if (value !== current) void link(identity, value);
                else { setChange({identity, value}); setError(""); }
              }}>
              <option value="">{t("Fără asociere")}</option>
              <optgroup label={t("Echipe de pe site")}>{teams.map(team => <option key={team.id} value={team.id}>{labels.get(team.id)}</option>)}</optgroup>
              <optgroup label={t("Nume din Excel")}>{identities.filter(item => item.id !== identity.id && !data?.aliases[item.id]).map(item =>
                <option key={item.id} value={"alias:" + item.id}>{item.name}</option>)}</optgroup>
            </select>
            <div className="min-w-0 space-y-3 rounded-xl bg-purple-950/40 p-3 text-sm text-purple-200 sm:col-span-2">
              {error && <p role="alert" className="[overflow-wrap:anywhere] text-red-300">{t(error)}</p>}
              {savingLink && <p role="status">{t("Se încarcă…")}</p>}
              {review && <>
                <p className="[overflow-wrap:anywhere] font-semibold text-white">{review.before} → {review.after}</p>
                <p>{t("Rezultate afectate")} · {review.records.length}</p>
                <ul className="max-h-60 divide-y divide-purple-800/50 overflow-auto" tabIndex={0}>
                  {review.records.map((row,i) => <li key={i} className="[overflow-wrap:anywhere] py-2">
                    {t("Sezonul")} {row.season} · {t("Ediția {0}", [row.edition])} · {new Date(row.date).toLocaleDateString(locale(), {timeZone:"Europe/Bucharest"})}
                    <br />{row.name} → {row.display} · <strong className="text-amber-300">{format(row.score)} {t("Puncte")}</strong>
                  </li>)}
                </ul>
                <button className="mr-3 rounded-lg bg-amber-400 px-3 py-2 font-semibold text-purple-950"
                  onClick={() => void link(identity, change.value, review.token)}>{t("Confirmă asocierea")}</button>
              </>}
              <button className="px-3 py-2 underline" disabled={!!savingLink} onClick={() => { setChange(undefined); setError(""); }}>{t("Anulează")}</button>
            </div>
          </>}
        </div>;
      })}</div>
    </div>
  </div>;
}
