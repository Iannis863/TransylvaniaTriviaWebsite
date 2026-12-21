import { useEffect, useState } from "react";
import { locale, t } from "@/lib/i18n";
import { sourceIds, sources, type AcquisitionReport } from "@shared/acquisition";

const panel = "min-w-0 rounded-2xl border border-purple-800/50 bg-purple-950/20 p-4 sm:p-5";
const select = "mt-1 block w-full min-w-0 rounded-xl border border-purple-700/50 bg-[#16082b] p-3 text-sm text-white";
const table = "w-full text-left text-sm text-purple-100 [&_th]:pb-3 [&_th]:font-medium [&_th]:text-purple-300 [&_td]:border-t [&_td]:border-purple-800/30 [&_td]:py-2 [&_td]:pr-2 [&_td]:break-words";
const heading = "mb-3 text-xl tracking-wider text-amber-300";

export default function AdminAcquisition({ api }: { api: (method: string, path: string) => Promise<AcquisitionReport> }) {
  const [season, setSeason] = useState("");
  const [edition, setEdition] = useState("");
  const [data, setData] = useState<AcquisitionReport>();
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    let cancelled = false;
    setState("loading");
    api("GET", "/api/admin/acquisition?" + new URLSearchParams({ season, edition }))
      .then(result => { if (!cancelled) { setData(result); setState("ready"); } })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, [api, season, edition, refresh]);

  const editions = data?.editions ?? [];
  const labels = new Map(editions.map(item => [item.id, item.label]));
  const columns = ["Numele echipei", "Sursă", "Detalii", "Ediția răspunsului", "Data răspunsului"];
  const explanations = data?.records.filter(r => r.source === "other" && r.sourceDetails?.trim()) ?? [];
  const displayDate = (date: string) => new Date(date).toLocaleString(locale(), {
    timeZone: "Europe/Bucharest", dateStyle: "medium", timeStyle: "short",
  });
  const answered = data?.records.length ?? 0;
  const percent = (n: number, total: number) => (total ? n / total : 0).toLocaleString(locale(), { style: "percent", maximumFractionDigits: 1 });
  return <section className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-3xl text-gold-gradient">{t("Surse de înscriere")}</h2>
      <button onClick={() => setRefresh(n => n + 1)} className="rounded-lg border border-purple-700 px-3 py-2 text-sm text-purple-200">{t("Reîncarcă")}</button>
    </div>
    <div className="grid gap-3 text-sm text-purple-200 sm:grid-cols-2">
      <label className="min-w-0">{t("Sezon")}
        <select aria-label={t("Sezon")} className={select} value={season} onChange={e => { setSeason(e.target.value); setEdition(""); }}>
          <option value="">{t("Toate sezoanele")}</option>
          {[...new Set(editions.map(item => item.season))].map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="min-w-0">{t("Ediție")}
        <select aria-label={t("Ediție")} className={select} value={edition} onChange={e => setEdition(e.target.value)}>
          <option value="">{t("Toate edițiile")}</option>
          {editions.filter(item => !season || item.season === season).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
    </div>
    <p className="text-xs leading-relaxed text-purple-300">{t("Echipele sunt numărate o singură dată în selecție. Data și ediția indică momentul răspunsului, care poate fi diferit de debutul echipei.")}</p>
    {state === "loading" ? <p role="status">{t("Se încarcă…")}</p> : state === "error" || !data ?
      <p role="alert" className="text-amber-200">{t("Sursele de înscriere nu au putut fi încărcate.")}</p> : <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[[t("Echipe unice"), data.total], [t("Cu răspuns"), answered], [t("Fără răspuns în selecție"), data.total - answered],
          [t("Rata de răspuns"), percent(answered, data.total)]].map(([label, value]) =>
          <div className={panel} key={label}><dt className="text-xs text-purple-200">{label}</dt>
            <dd className="mt-1 text-xl font-bold tabular-nums text-amber-300">{value}</dd></div>)}
      </dl>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className={panel}>
          <h3 className={heading}>{t("Surse declarate")}</h3>
          <table className={table}>
            <thead><tr><th>{t("Sursă")}</th><th>{t("Număr echipe")}</th><th>{t("Procent")}</th></tr></thead>
            <tbody>{sourceIds.map(id => {
              const count = data.records.filter(record => record.source === id).length;
              if (id === "university" && !count) return null;
              return <tr key={id}><td>{t(sources[id])}</td><td>{count}</td><td>{percent(count, answered)}</td></tr>;
            })}</tbody>
          </table>
        </div>
        <div className={panel}>
          <h3 className={heading}>{t("Recomandări între echipe")}</h3>
          <table className={table + " table-fixed"}>
            <thead><tr><th>{t("Echipa care a recomandat")}</th><th>{t("Număr echipe")}</th></tr></thead>
            <tbody>{data.referrals.map(row => <tr key={row.name}><td>{row.name}</td><td>{row.count}</td></tr>)}</tbody>
          </table>
          <p className="mt-3 text-xs text-purple-300">{t("Recomandări fără nume de echipă: {0}", [data.unnamedReferrals])}</p>
        </div>
      </div>
      {explanations.length > 0 && <div className={panel}>
        <h3 className={heading}>{t("Alte surse raportate")}</h3>
        <ul className="divide-y divide-purple-800/30 text-sm text-purple-100">
          {explanations.map(record => <li key={record.teamName} className="break-words py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <strong className="min-w-0 font-semibold">{record.teamName}</strong>
              <time className="text-xs text-purple-300" dateTime={record.answeredAt}>{displayDate(record.answeredAt)}</time>
            </div>
            <p className="mt-1">{record.sourceDetails}</p>
          </li>)}
        </ul>
      </div>}
      <div className={panel}>
        <h3 className={heading}>{t("Răspunsuri individuale")}</h3>
        <div className="overflow-x-auto">
          <table className={table + " table-fixed max-lg:block max-lg:[&_tbody]:block max-lg:[&_td]:block max-lg:[&_td]:border-0 max-lg:[&_td]:p-0"}>
            <thead className="max-lg:sr-only"><tr>{columns.map(key =>
              <th key={key}>{t(key)}</th>)}</tr></thead>
            <tbody>{data.records.map((r, i) => <tr key={i} className="max-lg:grid max-lg:gap-2 max-lg:border-t max-lg:border-purple-800/50 max-lg:py-3">
              {[r.teamName, t(sources[r.source]), r.referrer ?? r.sourceDetails ?? "—", labels.get(r.editionId),
                displayDate(r.answeredAt)].map((value, j) =>
                <td key={columns[j]}><span aria-hidden className="block text-xs text-purple-300 lg:hidden">{t(columns[j])}</span>{value}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {!answered && <p className="text-sm text-purple-300">{t("Nu există răspunsuri pentru selecția curentă.")}</p>}
      </div>
    </>}
  </section>;
}
