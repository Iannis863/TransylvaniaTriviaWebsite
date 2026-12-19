import { locale } from "@/lib/i18n";
import { t, useLanguage } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { EMAIL_LOGO_PATH, EMAIL_LOGO_URL } from "@shared/email-brand";

interface Payload { to: string; subject: string; html: string; text: string }
interface Delivery { id: string; kind: string; payload: Payload; eventDate: string; sentAt: string | null; cancelledAt: string | null; lastAttemptAt: string | null; lastError: string | null }
interface EmailData {
  from: string; provider: string; configured: boolean;
  templates: { member: boolean; raw?: { subject: string; message: string }; kind: string; audience: string; payload: Payload }[];
  deliveries: Delivery[];
}
const labels: Record<string, string> = { confirmation: "Confirmare / acceptare", waitlist: "Listă de așteptare", "waitlist-admin": "Alertă pentru organizator", reminder: "Memento", "password-reset": "Resetare parolă", welcome: "Cont creat cu succes", "games-completed": "Secret deblocat" };
const date = (value: string | null) => value ? new Date(value).toLocaleString(locale(), { timeZone: "Europe/Bucharest" }) : "—";
export default function AdminEmails({ api }: { api: (method: string, path: string, body?: unknown) => Promise<any> }) {
  const language = useLanguage();
  const [data, setData] = useState<EmailData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState("template:0");
  const latestRequest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true); setError("");
    try {
      const next: EmailData = await api("GET", `/api/admin/emails?language=${language}`);
      if (request !== latestRequest.current) return;
      setData(next);
      setSelected(previous => {
        const exists = previous.startsWith("template:")
          ? !!next.templates[Number(previous.split(":")[1])]
          : next.deliveries.some(item => item.id === previous);
        return exists ? previous : "template:0";
      });
    } catch (error) {
      if (request === latestRequest.current) setError(error instanceof Error ? error.message : t("Emailurile nu au putut fi încărcate."));
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [api, language]);
  useEffect(() => {
    // Never display a previous language's preview while its replacement is loading.
    setData(null);
    void load();
    return () => { ++latestRequest.current; };
  }, [load]);
  const template = selected.startsWith("template:") ? data?.templates[Number(selected.split(":")[1])] : undefined;
  const [saved, setSaved] = useState("");
  const payload = selected.startsWith("template:") ? data?.templates[Number(selected.split(":")[1])]?.payload : data?.deliveries.find(item => item.id === selected)?.payload;
  // Use the identical local asset before deployment; outbound messages retain the public HTTPS URL.
  const previewLogoUrl = `${window.location.origin}${EMAIL_LOGO_PATH}`;
  const previewBody = payload?.html.replaceAll(`src="${EMAIL_LOGO_URL}"`, `src="${previewLogoUrl}"`);
  const previewPolicy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${previewLogoUrl}">`;
  // Historical deliveries contain an HTML fragment; current templates are full documents.
  const previewHtml = previewBody?.includes("<head>")
    ? previewBody.replace("<head>", `<head>${previewPolicy}`)
    : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${previewPolicy}</head><body style="margin:0;padding:0;">${previewBody ?? ""}</body></html>`;
  return <div className="space-y-6 text-sm text-purple-200">
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-xl font-heading text-amber-300">{t("Emailuri automate")}</h2>
      <button className="underline text-amber-300 disabled:opacity-50" disabled={loading} onClick={load}>{loading ? t("Se încarcă…") : t("Reîncarcă emailurile")}</button>
    </div>
    {error && <p role="alert" className="text-red-300">{t(error)}</p>}
    {data && <>
      <div className="rounded-xl border border-purple-700/50 p-4 space-y-2">
        <p><strong>{t("Furnizor:")}</strong> {data.provider} · <strong>{t("Expeditor:")}</strong> {data.from}</p>
        <p className={data.configured ? "text-purple-200" : "text-amber-300"}>{data.configured ? t("Cheia Resend este configurată. Verificarea domeniului și a DNS-ului trebuie confirmată în Resend; prezența cheii nu dovedește livrarea.") : t("Cheia Resend lipsește în acest mediu. Emailurile automate rămân în așteptare; nimic nu este marcat ca trimis.")}</p>
        <p>{t("Previzualizările folosesc exact șabloanele aplicației, cu nume și cod demonstrative. Nu trimit emailuri. Afișarea finală poate varia între aplicațiile de email.")}</p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-purple-800/50">
        <table className="w-full text-left"><thead className="bg-purple-950/60"><tr><th className="p-3">Email</th><th className="p-3">{t("Când se trimite")}</th><th className="p-3">{t("Cui")}</th></tr></thead>
          <tbody className="divide-y divide-purple-800/40">
            <tr><td className="p-3">{t("Confirmare / acceptare")}</td><td className="p-3">{t("La înscrierea cu loc confirmat sau când quizmasterul acceptă echipa de pe lista de așteptare.")}</td><td className="p-3" rowSpan={3}>{t("Căpitanului și membrilor cu cont din echipă, fiecare cu numele său. Pentru o echipă fără conturi: doar contactului din formular.")}</td></tr>
            <tr><td className="p-3">{t("Listă de așteptare")}</td><td className="p-3">{t("La înscrierea fără loc disponibil. Spune explicit că locul nu este confirmat.")}</td></tr>
            <tr><td className="p-3">{t("Memento")}</td><td className="p-3">{t("Doar echipelor confirmate, în ziua evenimentului, după 12:00 și înainte de începere, ora României.")}</td></tr>
            <tr><td className="p-3">{t("Alertă pentru organizator")}</td><td className="p-3">{t("O dată pentru fiecare echipă nouă de pe lista de așteptare.")}</td><td className="p-3">contact@transilvaniatrivia.ro</td></tr>
            <tr><td className="p-3">{t("Resetare parolă")}</td><td className="p-3">{t("Imediat după solicitarea utilizatorului; codul expiră în 10 minute. Nu intră în coada de retrimitere.")}</td><td className="p-3">{t("Adresei contului.")}</td></tr>
            <tr><td className="p-3">{t("Cont creat cu succes")}</td><td className="p-3">{t("La crearea contului, cu detalii și acces la Echipa mea.")}</td><td className="p-3">{t("Titularului contului nou.")}</td></tr>
            <tr><td className="p-3">{t("Secret deblocat")}</td><td className="p-3">{t("După rezolvarea celor cinci jocuri într-o săptămână cu eveniment, o singură dată pe săptămână și destinatar.")}</td><td className="p-3">{t("Fiecărui membru al echipei.")}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-purple-300/80">{t("Pe Vercel Hobby, procesarea automată și reîncercările rulează zilnic prin cron la 10:00 UTC (12:00 iarna / 13:00 vara în România, cu variația de pornire a platformei). Înscrierile și acceptările verifică imediat și reminderul din acea zi. Local, verificarea rulează la 5 minute. Emailurile pentru evenimente trecute nu se mai trimit.")}</p>
      <p className="text-purple-300/80">{t("Emailurile de bun venit și de deblocare a secretului se încearcă imediat. Retrimiterile se opresc după 7 zile pentru bun venit și la resetarea săptămânii pentru secret.")}</p>
      <label className="block space-y-2"><span className="font-semibold">{t("Șablon demonstrativ")}</span>
        <select value={selected.startsWith("template:") ? selected : ""} onChange={e => setSelected(e.target.value)} className="w-full p-3 rounded-lg bg-purple-950 border border-purple-700 text-white">
          <option value="" disabled>{t("Alege un șablon")}</option>
          {data.templates.map((item, index) => <option key={index} value={`template:${index}`}>{t(labels[item.kind] ?? item.kind)} · {t(item.audience)}</option>)}
        </select>
      </label>
      {template && <form key={language+selected+JSON.stringify(template.raw)} className="space-y-3 rounded-xl border border-purple-700/50 p-4" onSubmit={async event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        setLoading(true); setSaved("");
        try {
          await api("PUT", "/api/admin/emails", { ...fields, language, kind: template.kind, member: template.member });
          await load(); setSaved(language+selected);
        } catch (e: any) { setError(e.message); setLoading(false); }
      }}>
        <label className="block">{t("Subiect:")}<input className="w-full rounded-lg border border-purple-700 bg-purple-950 p-3" name="subject" maxLength={180} defaultValue={template.raw?.subject} placeholder={t("Implicit")} /></label>
        <label className="block">{t("Mesaj introductiv")}<textarea className="w-full rounded-lg border border-purple-700 bg-purple-950 p-3" rows={3} name="message" maxLength={3000} defaultValue={template.raw?.message} placeholder={t("Implicit")} /></label>
        <p>{t("Lasă câmpurile goale pentru a folosi textul implicit. Modificările se aplică mesajelor noi.")} {template.kind !== "password-reset" && "{name}"} {template.kind !== "password-reset" && template.kind !== "welcome" && "{team}"}</p>
        <button disabled={loading} className="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-purple-950">{t("Salvează șablonul")}</button>
        {saved === language+selected && <p role="status">{t("Șablon salvat")}</p>}
      </form>}
      {payload && <div className="space-y-3 rounded-xl border border-purple-700/50 p-4">
        <p className="text-amber-300 font-semibold">{selected.startsWith("template:") ? t("Exemplu de email") : t("Conținutul exact salvat pentru acest destinatar")}</p>
        <p><strong>{t("Către:")}</strong> {payload.to}</p><p><strong>{t("Subiect:")}</strong> {payload.subject}</p>
        <iframe title={t("Previzualizare email HTML")} sandbox="" referrerPolicy="no-referrer" className="w-full h-[640px] rounded-lg bg-[#09040e]" srcDoc={previewHtml} />
        <details><summary className="cursor-pointer text-amber-300">{t("Versiunea text")}</summary><pre className="whitespace-pre-wrap break-words mt-3 text-xs">{payload.text}</pre></details>
      </div>}
      <div className="space-y-2">
        <h3 className="font-semibold text-amber-300">{t("Ultimele 200 de emailuri automate")}</h3>
        <p className="text-xs text-purple-300">{t("„Acceptat de Resend” confirmă acceptarea de către furnizor, nu livrarea în inbox. Codurile reale de resetare a parolei nu sunt afișate aici. Datele sunt în ora României.")}</p>
        {data.deliveries.length === 0 ? <p>{t("Niciun email automat înregistrat încă.")}</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">{t("Destinatar / tip")}</th><th className="p-2">Status</th><th className="p-2">{t("Ultima încercare")}</th><th className="p-2">{t("Acceptat de furnizor")}</th><th className="p-2">{t("Conținut")}</th></tr></thead><tbody>
          {data.deliveries.map(item => <tr key={item.id} className="border-t border-purple-800/40">
            <td className="p-2">{item.payload.to}<br />{t(labels[item.kind] ?? item.kind)}</td>
            <td className="p-2">{item.sentAt ? t("Acceptat de Resend") : item.cancelledAt ? t("Anulat (status schimbat)") : new Date(item.eventDate) <= new Date() ? t("Expirat") : t("În așteptare")}{item.lastError && <p className="text-amber-300 mt-1">{item.lastError}</p>}</td>
            <td className="p-2">{date(item.lastAttemptAt)}</td><td className="p-2">{date(item.sentAt)}</td>
            <td className="p-2"><button onClick={() => setSelected(item.id)} className="underline text-amber-300">{t("Vezi emailul")}</button></td>
          </tr>)}
        </tbody></table></div>}
      </div>
    </>}
  </div>;
}
