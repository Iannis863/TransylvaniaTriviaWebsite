import { useCallback, useEffect, useRef, useState } from "react";
import { CampaignPreview } from "@/pages/Christmas";
import { day, editions, names, opens, stamp, type Dashboard, type Entry, type Pending } from "@shared/christmas";

type Api = (method: string, path: string, body?: unknown) => Promise<any>;
type Run = (action: string, fields?: Record<string, unknown>) => void;
const url = "/api/admin/christmas";
const box = "rounded-xl border border-purple-700/50 bg-purple-950/25 p-4 space-y-3";
const button =
  "rounded-lg border border-purple-400/40 bg-purple-900/40 px-3 py-2 text-purple-50 hover:bg-purple-800 disabled:opacity-50";
const primary = "rounded-lg bg-amber-300 px-4 py-2 font-bold text-purple-950 disabled:opacity-50";
const input = "rounded-lg bg-black/50 border border-purple-500/60 px-3 py-2 text-white min-w-0 max-w-full";
const labels = {
  disabled: "Inactiv",
  scheduled: "Programat",
  open: "Deschis",
  closed: "În așteptarea rezultatelor",
  provisional: "Rezultate provizorii",
  final: "Rezultate finale",
  archived: "Arhivat",
};
const actions: Record<string, string> = {
  enable: "Activare",
  pause: "Suspendare",
  resume: "Reluare",
  exclude: "Excludere",
  restore: "Restabilire",
  duplicate: "Duplicat confirmat",
  correct: "Corectare cont",
  appeal: "Contestație",
  resolve: "Soluționare",
  publish: "Publicare provizorie",
  final: "Publicare finală",
  contact: "Contact încercat",
  claim: "Inițiere în termen",
  verify: "Validare",
  reconfirm: "Reconfirmare acord",
  withdraw: "Retragere acord",
  assign: "Alocare",
  expire: "Expirare",
  redeem: "Folosire",
  archive: "Arhivare",
  removed: "Eliminare din postări",
  cleanup: "Curățare",
};
function reason(run: Run, action: string, fields: Record<string, unknown> = {}) {
  const message = ["pause", "resume"].includes(action)
    ? "Mesaj public despre incident sau soluție. Fără date personale."
    : "Motiv verificat sau decizie motivată. Nu copia mesaje ori date personale.";
  const reason = prompt(message)?.trim();
  if (reason) run(action, { ...fields, reason });
}
function Ticket({ item, run }: { item: Pending; run: Run }) {
  const { id, ticket: t } = item;
  if (t?.redeemed || t?.expired)
    return (
      <p>
        {t.redeemed ? "Folosit" : "Expirat"} · {stamp(t.redeemed ?? t.expired)} · {t.team} · {t.edition}
      </p>
    );
  return (
    <section className={box}>
      <h4 className="font-bold text-amber-200">O singură intrare · 10 lei · CinCin</h4>
      {t && (
        <p>
          {t.team} · {t.edition} · {t.transfer ? "Transfer" : "Personal"} {t.fallback}
        </p>
      )}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          run("assign", {
            id,
            team: f.get("team"),
            edition: f.get("edition"),
            transfer: f.get("use") === "transfer",
            fallback: f.get("fallback") || undefined,
            reason: f.get("reason") || undefined,
          });
        }}
      >
        <input
          className={input}
          name="team"
          aria-label="Echipă"
          placeholder="Echipă"
          required
          maxLength={100}
          defaultValue={t?.team}
        />
        <select className={input} name="use" aria-label="Utilizare" defaultValue={t?.transfer ? "transfer" : "self"}>
          <option value="self">Personal</option>
          <option value="transfer">Transfer</option>
        </select>
        <input
          className={input}
          type="date"
          name="edition"
          list={"dates-" + id}
          aria-label="Ediție"
          required
          defaultValue={t?.edition}
        />
        <datalist id={"dates-" + id}>
          {editions.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </datalist>
        <select className={input} name="fallback" aria-label="Excepție">
          <option value="">5, 12, 19, 26 ianuarie 2027</option>
          <option value="anulare">Anulare de organizator</option>
          <option value="indisponibilitate">Fără locuri la validare</option>
        </select>
        <input className={input} name="reason" aria-label="Motiv excepție" placeholder="Motiv excepție" />
        <button className={button}>Salvează instrucțiunea din DM</button>
      </form>
      {t && (
        <button
          className={primary}
          onClick={() => {
            if (
              confirm(
                "La CinCin, ai verificat rezervarea confirmată, echipa și contul câștigătorului pentru azi? Folosire definitivă.",
              )
            )
              run("redeem", { id, team: t.team, edition: t.edition, handle: item.handle, confirmed: true });
          }}
        >
          Marchează folosit
        </button>
      )}
      <button className={button} onClick={() => reason(run, "expire", { id })}>
        Confirmă expirarea după ultima ediție
      </button>
    </section>
  );
}
function Row({ r, data, run, place }: { r: Entry; data: Dashboard; run: Run; place: number }) {
  const { id, review: v } = r;
  const final = data.state.final;
  const candidate = place > 0 && place <= 5;
  return (
    <details className={box}>
      <summary className="cursor-pointer break-words leading-6">
        <strong className="text-amber-200">
          #{id} · {names[r.platform]} @{r.handle}
        </strong>{" "}
        · {r.estimate} · {stamp(r.at)}
        <br />
        {r.excluded
          ? "Exclus"
          : place
            ? (candidate ? "Loc " : "Rezervă ") + (candidate ? place : place - 5)
            : "Înregistrat"}
        {v.appeal && " · ⚠ Contestație"}
        {v.published && " · Publicat"}
        {v.verified && " · Validat"}
        {v.ticket && " · " + v.ticket.team + " · " + v.ticket.edition}
        {v.ticket?.redeemed && " · Folosit"}
      </summary>
      <p>
        Link · {names[r.source]} · Declarație {r.version} · {stamp(r.accepted)}
        <br />
        Acord publicare {r.notice} · {r.optIn ? "Da" : "Nu"} · {stamp(r.chosen)} · Reconfirmat {stamp(v.reconfirmed)} ·
        Retras {stamp(v.withdrawn)}
      </p>
      {v.rejected && (
        <p>
          Excludere · {stamp(v.rejected)} · Contestație până la {stamp(v.rejected + 2 * day)}
        </p>
      )}
      {v.appeal && (
        <p className="text-amber-200">
          Contestație · răspunde până la {stamp(v.replyBy)}. Cere estimarea în privat înainte să o dezvălui.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={button} onClick={() => reason(run, v.appeal ? "resolve" : "appeal", { id })}>
          {v.appeal ? "Soluționează" : "Deschide contestație"}
        </button>
        {r.optIn && !v.withdrawn && (
          <button className={button} onClick={() => run("withdraw", { id })}>
            Retrage acordul și maschează
          </button>
        )}
        {!final && (
          <>
            <button
              className={button}
              onClick={() => reason(run, r.excluded ? "restore" : v.published ? "reject" : "exclude", { id })}
            >
              {r.excluded ? "Restabilește" : v.published ? "Respinge cu motiv" : "Exclude cu motiv"}
            </button>
            {!r.excluded && (
              <>
                <button
                  className={button}
                  onClick={() => {
                    const handle = prompt("Nume unic verificat pe aceeași platformă", r.handle);
                    if (handle) reason(run, "correct", { id, handle });
                  }}
                >
                  Corectează contul verificat
                </button>
                <button
                  className={button}
                  onClick={() => {
                    const other = prompt("Numărul celeilalte înscrieri a aceleiași persoane. Păstrăm prima validă.");
                    if (other) reason(run, "duplicate", { id, other });
                  }}
                >
                  Duplicat dovedit
                </button>
              </>
            )}
          </>
        )}
      </div>
      {!final && candidate && v.published && !v.appeal && (
        <div className={box}>
          <p>
            Anunț · {stamp(v.published)} · Termen · {stamp(v.published + 2 * day)}
            <br />
            Contact · {stamp(v.contacted)} · Inițiere · {stamp(v.initiated)} · Verificare · {stamp(v.verified)}
          </p>
          {!v.contacted && (
            <button className={button} onClick={() => run("contact", { id })}>
              Am încercat contactul individual
            </button>
          )}
          {!v.initiated && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const value = new FormData(e.currentTarget).get("time");
                run("claim", { id, initiated: Date.parse(value + "+02:00") });
              }}
            >
              <label>
                Primul DM sau e-mail · ora României{" "}
                <input type="datetime-local" step="1" className={input} required name="time" />
              </label>
              <button className={button}>Înregistrează inițierea</button>
            </form>
          )}
          {v.initiated && !v.verified && (
            <button className={button} onClick={() => run("verify", { id, confirmed: true })}>
              Am verificat contul și participarea personală prin DM
            </button>
          )}
          {v.verified && r.optIn && !v.reconfirmed && !v.withdrawn && (
            <button className={button} onClick={() => run("reconfirm", { id, confirmed: true })}>
              A reconfirmat explicit publicarea prin DM
            </button>
          )}
        </div>
      )}
      {final && candidate && !v.appeal && !data.state.archived && <Ticket item={{ ...r, ...v }} run={run} />}
    </details>
  );
}
export default function AdminChristmas({ api }: { api: Api }) {
  const [data, setData] = useState<Dashboard>();
  const [preview, setPreview] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const alert = useRef<HTMLParagraphElement>(null);
  const load = useCallback(async () => {
    setError("");
    try {
      setData(await api("GET", url));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  const run: Run = async (action, fields = {}) => {
    if (busy || !data) return;
    setBusy(true);
    try {
      await api("POST", url, { action, ...fields, revision: data.state.revision ?? 0 });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  async function download() {
    try {
      const { csv } = await api("GET", url + "/export");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
      link.download = "pariul-privat.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const s = data?.state;
  const ids = data?.ranking.slice(0, 5);
  const position = new Map(data?.ranking.map((id, i) => [id, i + 1]));
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 break-words text-sm text-purple-100">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-bold text-amber-200">Pariul de Crăciun</h2>
        <button className={button} onClick={() => load()}>
          Reîncarcă
        </button>
        <button className={primary} onClick={() => setPreview(!preview)}>
          {preview ? "Închide previzualizarea" : "Previzualizare activă"}
        </button>
      </div>
      {error && (
        <p ref={alert} tabIndex={-1} role="alert" className="text-rose-200">
          {error}
        </p>
      )}
      {preview ? (
        <div className={box}>
          <p className="text-center text-amber-300">Simulare locală · timp și contor fictive · fără salvare</p>
          <CampaignPreview />
        </div>
      ) : (
        data &&
        s && (
          <>
            <div className={box}>
              <p>
                <strong>{labels[data.phase]}</strong> · {stamp(data.now)} · România · Răspuns{" "}
                {data.frozen ? "configurat și blocat" : "neconfigurat"}
              </p>
              <p>
                23 decembrie 2026, 17:50 – 25 decembrie 2026, 23:59 inclusiv ·{" "}
                <a target="_blank" rel="noreferrer" className="underline" href="/pariudecraciun/regulament">
                  Regulament v3
                </a>
              </p>
              {!data.db ? (
                <p>Fără conexiune la baza de date. Este disponibilă simularea.</p>
              ) : !s.enabled ? (
                data.now >= opens ? (
                  <p>Data de început a trecut. Actualizează calendarul și regulamentul înainte de lansare.</p>
                ) : (
                  <form
                    className="space-y-3"
                    autoComplete="off"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      if (f.get("reference") !== f.get("repeat")) return setError("Răspunsurile nu coincid.");
                      if (confirm("Blochezi definitiv răspunsul și programezi deschiderea publică?")) {
                        run("enable", { reference: f.get("reference"), confirmed: true });
                        e.currentTarget.reset();
                      }
                    }}
                  >
                    <div className="flex flex-wrap gap-2">
                      {["reference", "repeat"].map((name, i) => (
                        <input
                          key={name}
                          type="password"
                          autoComplete="new-password"
                          name={name}
                          inputMode="numeric"
                          pattern="[0-9]{1,32}"
                          required
                          placeholder={i ? "Repetă răspunsul" : "Răspuns privat"}
                          aria-label={i ? "Repetă răspunsul" : "Răspuns privat"}
                          className={input}
                        />
                      ))}
                    </div>
                    <label className="block">
                      <input type="checkbox" required /> Am verificat răspunsul, calendarul, regulamentul,
                      organizatorul, încadrarea concursului, datele personale, furnizorii, transferurile, drepturile,
                      linkurile și inboxurile.
                    </label>
                    <button className={primary}>Blochează răspunsul și programează</button>
                  </form>
                )
              ) : (
                ["scheduled", "disabled", "open"].includes(data.phase) && (
                  <button className={button} onClick={() => reason(run, s.paused ? "resume" : "pause")}>
                    {s.paused ? "Reia cu explicație" : "Suspendă pentru incident"}
                  </button>
                )
              )}
              {s.incident && <p>{s.incident}</p>}
            </div>
            <div className={box}>
              <p>
                {data.totals.received} înregistrate · {data.totals.valid} neexcluse · distribuții din{" "}
                {data.totals.valid} neexcluse
              </p>
              {(["source", "platform"] as const).map((k) => (
                <div key={k}>
                  <strong>{k === "source" ? "Sursa linkului" : "Platforma contului"}</strong>
                  <p>
                    {Object.entries(data.totals[k])
                      .map(
                        ([key, n]) =>
                          names[key as keyof typeof names] +
                          " " +
                          n +
                          " (" +
                          ((n * 100) / (data.totals.valid || 1)).toFixed(1) +
                          "%)",
                      )
                      .join(" · ")}
                  </p>
                </div>
              ))}
              {!!data.entries.length && (
                <button className={button} onClick={download}>
                  Descarcă CSV privat
                </button>
              )}
            </div>
            {data.db && (
              <div className={box}>
                <p>
                  Ultima curățare · {stamp(s.cleanup)} · Ștergere efectuată · {stamp(s.purged)}
                </p>
                {s.final && (
                  <p>
                    Eliminare postări până la {stamp(s.final + 30 * day)} · Curățare programată din{" "}
                    {stamp(s.final + 89 * day)}
                  </p>
                )}
                {(s.removal || (s.final && data.now >= s.final + 30 * day && !s.removed)) && (
                  <button className={primary} onClick={() => run("removed")}>
                    Elimină acum datele din postări și confirmă aici
                  </button>
                )}
                <button className={button} onClick={() => run("cleanup")}>
                  Rulează curățarea
                </button>
                {s.final && !s.archived && (
                  <button className={button} onClick={() => run("archive")}>
                    Arhivează după acordarea premiilor
                  </button>
                )}
              </div>
            )}
            {["closed", "provisional"].includes(data.phase) && (
              <div className={box}>
                <p>
                  Candidați · {ids?.map((id) => "#" + id).join(", ") || "Niciunul"} · Rezerve în ordinea clasamentului
                  de mai jos.
                </p>
                <p>
                  Verifică persoanele distincte, conturile și contestațiile. Contactează manual fiecare candidat. În
                  litigiu, cere estimarea înainte de a o dezvălui.
                </p>
                {s.updated && (
                  <p>
                    Publicare · {stamp(s.updated)} · Termen contestații ·{" "}
                    {stamp(Math.max(s.updated + 2 * day, s.holdUntil ?? 0))}
                  </p>
                )}
                {["publish", ...(s.updated ? ["final"] : [])].map((a) => (
                  <button
                    key={a}
                    className={button}
                    onClick={() => {
                      if (confirm("Ai revizuit lista și aprobi publicarea pe site? " + actions[a]))
                        run(a, { ids, confirmed: true });
                    }}
                  >
                    {actions[a]}
                  </button>
                ))}
              </div>
            )}
            {data.results.reference && (
              <p>
                Răspuns publicat · {data.results.reference} · Lista finală · {stamp(s.final)}
              </p>
            )}
            {data.pending.map((item) => (
              <div key={item.id} className={box}>
                <p>
                  Caz rămas · {names[item.platform]} @{item.handle} {item.estimate}
                </p>
                {item.appeal ? (
                  <button className={button} onClick={() => reason(run, "resolve", { id: item.id })}>
                    Soluționează contestația · {stamp(item.replyBy)}
                  </button>
                ) : (
                  <Ticket item={item} run={run} />
                )}
              </div>
            ))}
            <h3 className="font-bold">{data.ranking.length ? "Clasament și rezerve" : "Istoric înscrieri"}</h3>
            {[...data.entries]
              .sort((a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity))
              .map((r) => (
                <Row key={r.id} r={r} data={data} run={run} place={position.get(r.id) ?? 0} />
              ))}
            <details className={box}>
              <summary className="cursor-pointer">Jurnal decizii ({data.audit.length})</summary>
              {data.audit.map((e, i) => (
                <p key={i}>
                  {stamp(e.at)} · {actions[e.action]} {e.id && "#" + e.id} {e.detail} {e.reason}
                </p>
              ))}
            </details>
          </>
        )
      )}
    </fieldset>
  );
}
