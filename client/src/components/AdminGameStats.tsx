import { useQuery } from "@tanstack/react-query";
import type { WeeklyStats } from "../../../server/game-routes";
import { t } from "@/lib/i18n";

export default function AdminGameStats({ index, api }: {
  index: number; api: (method: string, url: string) => Promise<WeeklyStats>;
}) {
  const query = useQuery({
    queryKey: ["admin-game-stats", index], queryFn: () => api("GET", "/api/admin/games/" + index + "/stats"),
    staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, retry: false,
  });
  const stats = query.data;
  if (query.isError) return <button onClick={() => query.refetch()}>{t("Reîncearcă")}</button>;
  if (!stats) return <p>{t("Se încarcă…")}</p>;
  const labels = ["Wordle", t("Atinge Ținta"), t("Cronologie"), t("Conexiuni"), t("Ghicește Țara")];
  const titles = { team: t("Echipe"), solo: t("Jucători fără echipă"), guest: t("Browsere vizitatori") };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p>{stats.tracking ? t("Rezultate unice pe săptămână") : t("Colectarea statisticilor este oprită.")}</p>
      <button className="underline" disabled={query.isFetching} onClick={() => query.refetch()}>{t("Reîmprospătează")}</button>
    </div>
    {!stats.sections.some(group => group.rows.length) ? <p>{t("Date indisponibile")}</p> :
      stats.sections.map(({ kind, rows, starts, finished, totals }) => <section key={kind} className="space-y-3">
        <h3 className="font-semibold text-lg text-amber-300">{titles[kind]}</h3>
        {kind === "guest" && <p>{t("Un browser poate fi folosit de mai multe persoane.")}</p>}
        {!rows.length ? <p>{t("Date indisponibile")}</p> : <>
          <p>{starts > 0 && <>{t("Au început")} <b>{starts}</b> · </>}{t("Finalizări observate")} 5/5 <b>{finished}</b></p>
          <div className="overflow-x-auto rounded-lg border border-purple-800/50">
            <table className="w-full min-w-[690px] table-fixed text-left text-xs [overflow-wrap:anywhere] [&_td]:p-2 [&_th]:p-2">
              <thead className="bg-purple-900/40">
                <tr><th>{titles[kind]}</th>{labels.map(label => <th key={label}>{label}</th>)}<th>{t("Progres")}</th></tr>
                {starts > 0 && <tr><th>{t("Au început")}</th>{totals.map(game => <td key={game.type}>{game.starts}</td>)}<td>{starts}</td></tr>}
                <tr><th>{t("Rezolvări observate")}</th>{totals.map(game => <td key={game.type}>{game.solves}</td>)}<td>{finished} × 5/5</td></tr>
              </thead>
              <tbody>{rows.map((row,i) => <tr key={i} className="border-t border-purple-800/50">
                <th scope="row">{row.name}</th>
                {totals.map(({ type }) => {
                  const game = row.games[type];
                  return <td key={type} className={game?.solved ? "text-emerald-300" : ""}>
                    {game?.solved ? game.solver ?? t("Rezolvat") : game?.started ? t("Început") : "—"}
                  </td>;
                })}
                <td>{row.count}/5</td>
              </tr>)}</tbody>
            </table>
          </div>
        </>}
      </section>)}
  </div>;
}
