import { Fragment, useState } from "react";
import { linkedRow, useLeaderboard } from "@/lib/leaderboard";
import { ChevronDown, Trophy } from "lucide-react";
import { t, locale, useLanguage } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import { leaderboardScoreKey, leaderboardStandings, type PublicLeaderboard } from "@shared/leaderboard";

export default function LeaderboardSection() {
  useLanguage();
  const { user, team } = useAuth();
  const [selection, setSelection] = useState(() => new URLSearchParams(location.search));
  const [expanded, setExpanded] = useState<string>();
  const query = useLeaderboard();
  const data = query.data;
  const ownId = linkedRow(data, user?.teamId, team?.id);
  const requested = selection.get("standings");
  const season = requested === "all" ? undefined : data?.seasons.find(item => item.id === requested)
    ?? data?.seasons.find(item => item.id === data.currentSeasonId);
  const selectedSeason = season?.id ?? "all";
  const edition = selectedSeason === requested ? selection.get("edition") : null;
  const selectedEdition = edition && season?.editions.some(item => String(item.number) === edition) ? edition : "all";
  const compact = !!season && selectedEdition === "all";
  function select(id: string, value = "all") {
    const url = new URL(location.href);
    url.searchParams.set("standings", id);
    if (value === "all") url.searchParams.delete("edition");
    else url.searchParams.set("edition", value);
    history.replaceState(history.state, "", url);
    setSelection(url.searchParams);
    setExpanded(undefined);
  }
  const lastSeason = season ?? data?.seasons.filter(item => item.editions.length)
    .sort((a,b) => Date.parse(b.editions.at(-1)!.eventDate) - Date.parse(a.editions.at(-1)!.eventDate))[0];
  const last = lastSeason?.editions.at(-1);
  const update = season ? season.updatedAt : data?.seasons.map(item => item.updatedAt).filter(Boolean).sort().at(-1);
  const date = (value: string) => new Date(value).toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", day: "numeric", month: "short", year: "numeric" });
  const format = (units: number) => (units / 100).toLocaleString(locale(), { maximumFractionDigits: 2 });
  const label = (item: PublicLeaderboard["seasons"][number]) => item.name || t("Sezonul {0} · {1}–{2}", [item.number, item.startYear, item.startYear + 1]);
  const columns = season
    ? season.editions.filter(item => selectedEdition === "all" || String(item.number) === selectedEdition).map(item => ({ id: leaderboardScoreKey(season.id, item.number), label: t("Ediția {0}", [item.number]), keys: [leaderboardScoreKey(season.id, item.number)] }))
    : (data?.seasons ?? []).filter(item => item.editions.length).reverse().map(item => ({ id: item.id, label: label(item), keys: item.editions.map(edition => leaderboardScoreKey(item.id, edition.number)) }));
  const rows = data ? leaderboardStandings(data, selectedSeason, selectedEdition === "all" ? undefined : Number(selectedEdition)) : [];
  const pad = compact ? "px-2.5 py-3 sm:px-4 sm:py-4" : "px-4 py-4";
  const control = "w-full sm:w-auto max-w-full rounded-lg border border-purple-700/60 bg-[#170a28] px-3 py-2.5 text-sm text-purple-100 focus:outline-none focus:ring-2 focus:ring-amber-400";
  return (
    <section id="leaderboard" className="px-4 py-12 md:py-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 text-center">
          <Trophy className="mx-auto mb-3 h-8 w-8 text-amber-400" aria-hidden />
          <h2 className="font-heading text-3xl tracking-widest text-gold-gradient sm:text-5xl">{t("CLASAMENT")}</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-purple-200/80">{t("Rezultatele fiecărei ediții, istoricul sezoanelor și punctele adunate de echipe.")}</p>
        </div>
        <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="min-w-0"><label className="mb-1 block text-xs text-purple-300" htmlFor="leaderboard-season">{t("Sezon")}</label>
            <select id="leaderboard-season" className={control} value={selectedSeason} onChange={event => select(event.target.value)}>
              <option value="all">{t("General · toate sezoanele")}</option>
              {data?.seasons.map(item => <option key={item.id} value={item.id}>{label(item)}</option>)}
            </select>
          </div>
          {season && <div><label className="mb-1 block text-xs text-purple-300" htmlFor="leaderboard-edition">{t("Ediție")}</label>
            <select id="leaderboard-edition" className={control} value={selectedEdition} onChange={event => select(selectedSeason, event.target.value)}>
              <option value="all">{t("Total sezon")}</option>
              {season.editions.map(item => <option key={item.number} value={item.number}>{t("Ediția {0}", [item.number])} · {new Date(item.eventDate).toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", day: "numeric", month: "short" })}</option>)}
            </select>
          </div>}
          {last && update && <p className="text-xs leading-relaxed text-purple-300/80 sm:ml-auto sm:text-right">
            {t("Ultima ediție publicată")} · {!season && t("Sezonul") + " " + lastSeason?.number + " · "}{t("Ediția {0}", [last.number])}
            <br />{t("Actualizat: {0}", [date(update)])}
          </p>}
        </div>
        {season?.number === 1 && <p className="mb-5 text-sm leading-relaxed text-purple-200/90">
          {t("Sezonul 1 · Contează toate cele 15 ediții. Pentru a câștiga jackpotul, echipa trebuie să fie prezentă la ultima ediție.")}{" "}
          <a className="inline-block text-amber-300 underline underline-offset-4 hover:text-amber-200" href="#season-rules"
            onClick={event => {
              const details = document.querySelector<HTMLDetailsElement>("#season-rules");
              if (!details) return;
              event.preventDefault();
              details.open = true;
              details.querySelector("summary")?.focus({preventScroll:true});
              details.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
            }}>{t("Vezi regulile de departajare")}</a>
        </p>}
        {query.isPending && <p role="status" className="py-10 text-center text-purple-200">{t("Se încarcă…")}</p>}
        {query.isError && <p role="alert" className="mb-4 text-center text-amber-200">{t("Clasamentul nu a putut fi încărcat.")} <button className="underline" onClick={() => void query.refetch()}>{t("Reîncearcă")}</button></p>}
        {data && !rows.length && <p className="rounded-2xl border border-purple-800/40 px-6 py-12 text-center text-purple-200/80">{season ? t("Nu există încă rezultate publicate pentru acest sezon.") : t("Rezultatele vor apărea aici după publicarea primului clasament.")}</p>}
        {!!rows.length && <div className="overflow-x-auto rounded-2xl border border-purple-700/40 bg-[#10051e]" tabIndex={0} role="region" aria-label={t("Tabel clasament")}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{season ? label(season) : t("General · toate sezoanele")}{selectedEdition !== "all" ? ` · ${t("Ediția {0}", [selectedEdition])}` : ""}</caption>
            <thead className="border-b border-purple-700/40 bg-purple-950/50 text-xs text-purple-300"><tr>
              <th scope="col" className={pad}>{t("Loc")}</th>
              <th scope="col" className={compact ? pad + " w-full sm:w-auto sm:min-w-44" : pad + " min-w-44"}>{t("Echipă")}</th>
              {columns.map(column => <th scope="col" key={column.id} className={`whitespace-nowrap px-4 py-4 text-right ${compact ? "hidden sm:table-cell" : ""}`}>{column.label}</th>)}
              <th scope="col" className={pad + " text-right text-amber-300"}>{compact && <span className="sm:hidden">{t("Puncte")}</span>}<span className={compact ? "hidden sm:inline" : ""}>{t("Total")}</span></th>
            </tr></thead>
            <tbody>{rows.map(row => {
              const own = row.id === ownId;
              const open = expanded === row.id;
              const name = <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}{own && <span className="mt-1 block text-xs font-semibold text-purple-200">{t("Echipa ta")}</span>}</span>;
              return <Fragment key={row.id}>
                <tr className={`border-b border-purple-800/25 last:border-0 ${own ? "bg-purple-600/20 shadow-[inset_3px_0_0_#c084fc]" : "hover:bg-purple-900/20"}`}>
                  <td className={`${pad} font-semibold ${row.rank <= 3 ? "text-amber-300" : "text-purple-300"}`}>{row.rank}</td>
                  <th scope="row" className={`${compact ? "px-1 py-1 sm:p-4" : pad} font-medium text-purple-50`}>
                    {compact && <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg py-1 text-left focus-visible:ring-2 focus-visible:ring-amber-300 sm:hidden"
                      aria-expanded={open} onClick={() => setExpanded(open ? undefined : row.id)}>
                      {name}<ChevronDown aria-hidden className={`size-6 shrink-0 rounded-full bg-purple-900/60 p-1 text-amber-300 ${open ? "rotate-180" : ""}`} />
                    </button>}
                    <span className={compact ? "hidden sm:block" : ""}>{name}</span>
                  </th>
                  {columns.map(column => <td key={column.id} className={`px-4 py-4 text-right tabular-nums text-purple-200 ${compact ? "hidden sm:table-cell" : ""}`}>{column.keys.some(key => row.scores[key] !== undefined) ? format(column.keys.reduce((sum, key) => sum + (row.scores[key] ?? 0), 0)) : "—"}</td>)}
                  <td className={pad + " text-right font-semibold tabular-nums text-amber-300"}>{format(row.visibleTotal)}</td>
                </tr>
                {compact && open && <tr className="bg-purple-950/30 sm:hidden"><td colSpan={3} className="px-4 py-2">
                  <dl className="divide-y divide-purple-800/40 text-xs text-purple-200">
                    {season.editions.map(item => {
                      const units = row.scores[leaderboardScoreKey(season.id,item.number)];
                      return <div key={item.number} className="flex items-center justify-between gap-2 py-2">
                        <dt>{t("Ediția {0}", [item.number])} · <time className="text-purple-300" dateTime={item.eventDate}>{date(item.eventDate)}</time></dt>
                        <dd className="font-medium tabular-nums">{units === undefined ? "—" : format(units)}</dd>
                      </div>;
                    })}
                  </dl>
                </td></tr>}
              </Fragment>;
            })}</tbody>
          </table>
        </div>}
        {!!rows.length && <p className="mt-3 text-xs text-purple-300/80">
          {!season && t("Totalul general adună toate edițiile publicate.")} {t("O liniuță indică absența, iar 0 este un scor valid. Echipele la egalitate împart același loc.")}
        </p>}
      </div>
    </section>
  );
}
