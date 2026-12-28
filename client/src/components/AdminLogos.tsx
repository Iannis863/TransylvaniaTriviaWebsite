import { useEffect, useState } from "react";
import { artwork, logoUrl, type Asset, type LogoPanel, type LogoSettings, type LogoStatus, type LogoWindow } from "@shared/logos";
import { bucharestDateTimeInput } from "@shared/custom-events";

const url = "/api/admin/website/logos";
const field = "min-w-0 max-w-full rounded-lg border border-purple-700/60 bg-[#10051e] px-2 py-2 text-white [color-scheme:dark]";
const button = "rounded-lg border border-purple-500/60 px-3 py-2 hover:border-amber-300";
const assets = Object.keys(artwork) as Asset[];
function AssetPicker({ value, set }: { value: Asset; set: (asset: Asset) => void }) {
  return <div className="flex items-center gap-2">
    <img alt="" className="size-12 object-contain" src={logoUrl(value)} />
    <select aria-label="Imagine" className={field} value={value} onChange={e => set(e.target.value as Asset)}>
      {assets.map(id => <option key={id} value={id}>{artwork[id]}</option>)}
    </select>
  </div>;
}
function Status({ data, title }: { data: LogoStatus; title: string }) {
  return <div className="flex items-center gap-4">
    <img className="size-20 object-contain" src={data.current.src} alt={data.current.label} />
    <div><h3 className="font-bold text-white">{title} · {data.current.label}</h3>
      <p>{data.current.reason}</p>
      <p className="text-amber-200">{data.next ? "Urmează " + data.next.label + " · " + bucharestDateTimeInput(new Date(data.next.at)).replace("T", " ") : "Fără schimbări programate"}</p>
    </div>
  </div>;
}

export default function AdminLogos({ api, preset }: { api: (method: string, url: string, body?: unknown) => Promise<unknown>; preset: string }) {
  const [panel, setPanel] = useState<LogoPanel>();
  const [draft, setDraft] = useState<LogoSettings>();
  const [preview, setPreview] = useState<LogoStatus>();
  const [at, setAt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [missing, setMissing] = useState<Asset[]>([]);
  useEffect(() => {
    let live = true;
    let timer: number;
    async function refresh() {
      try {
        const data = await api("GET", url) as LogoPanel;
        if (!live) return;
        setPanel(data);
        setAt(prev => prev || bucharestDateTimeInput(new Date(data.now)));
        timer = window.setTimeout(refresh, data.next ? Math.min(60000, Math.max(100, data.next.at - data.now)) : 60000);
      } catch (e) { if (live) setError((e as Error).message); }
    }
    void refresh();
    return () => { live = false; clearTimeout(timer); };
  }, [api, preset, panel?.settings.revision ?? 0]);
  if (!panel) return <p>{error || "Se încarcă logo-urile…"}</p>;
  const settings = draft ?? panel.settings;
  const { windows, finale, override } = settings;
  function edit(patch: Partial<LogoSettings>) {
    setSaved(false); setPreview(undefined); setError("");
    setDraft({ ...settings, ...patch });
  }
  function change(index: number, patch: Partial<LogoWindow>) {
    edit({ windows: windows.map((item, i) => i === index ? { ...item, ...patch } : item) });
  }
  async function submit(simulate: boolean) {
    setBusy(true); setError(""); setSaved(false);
    try {
      const result = await api("POST", url, { settings, preview: simulate ? at : undefined }) as LogoPanel;
      if (simulate) setPreview(result);
      else {
        setPanel(result); setDraft(undefined); setPreview(undefined); setSaved(true);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section aria-label="Logo-uri" onErrorCapture={event => {
    const target = event.target;
    if (target instanceof HTMLImageElement) {
      const asset = assets.find(id => target.getAttribute("src") === logoUrl(id));
      if (asset) setMissing(prev => prev.includes(asset) ? prev : [...prev, asset]);
    }
  }} className="space-y-3 rounded-xl border border-purple-800/50 bg-purple-950/20 p-4 text-sm text-purple-200">
    <Status data={panel} title="Logo-uri" />
    {missing.map(id => <p role="alert" key={id}>Imagine indisponibilă · {artwork[id]}. Verifică fișierul sau dezactivează intervalul. Site-ul încearcă logo-ul original.</p>)}
    {panel.warnings.map(w => <p key={w} className="text-amber-200">{w}</p>)}
    <details>
      <summary className="cursor-pointer py-2 font-semibold text-amber-300">Calendar și previzualizare</summary>
      <fieldset disabled={busy} className="min-w-0 space-y-4 pt-2">
        <p>Ora României · Intervalele încep la 00:00 și se încheie la 00:00 în prima zi fără logo. Modificările se aplică doar după salvare.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label>Dată și oră pentru simulare<input className={field + " block"} type="datetime-local" value={at} onChange={e => { setAt(e.target.value); setPreview(undefined); }} /></label>
          <button className={button} disabled={!at} onClick={() => submit(true)}>Previzualizează</button>
        </div>
        {preview && <div role="status"><Status data={preview} title="Simulare" />{preview.warnings.map(w => <p key={w}>{w}</p>)}</div>}
        <div className="flex flex-wrap items-center gap-3 border-y border-purple-800/60 py-3">
          <strong>Înlocuire temporară</strong>
          {override ? <>
            <AssetPicker value={override.asset} set={asset => edit({ override: { ...override, asset } })} />
            <label>Expiră la <input className={field} type="datetime-local" required value={override.until} onChange={e => edit({ override: { ...override, until: e.target.value } })} /></label>
            <button className={button} onClick={() => edit({ override: null })}>Revino la calendar</button>
          </> : <button className={button} onClick={() => edit({ override: { asset: "Logo", until: "" } })}>Alege un logo temporar</button>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label><input type="checkbox" checked={finale.enabled} onChange={e => edit({ finale: { ...finale, enabled: e.target.checked } })} /> Finală · până la 7 zile</label>
          <AssetPicker value={finale.asset} set={asset => edit({ finale: { ...finale, asset } })} />
          {panel.seasons.map(season => <label key={season.number}>Sezonul {season.number} <select className={field} value={finale.editions[season.number] ?? ""} onChange={e => {
            const editions = { ...finale.editions };
            if (e.target.value) editions[season.number] = e.target.value;
            else delete editions[season.number];
            edit({ finale: { ...finale, editions } });
          }}>
            <option value="">{season.number <= 2 ? "Automat · #15" : "Alege finala"}</option>
            {season.editions.map(e => <option value={e.id} key={e.id}>{e.label}</option>)}
          </select></label>)}
        </div>
        {panel.now < Date.parse("2027-01-02T00:00:00+02:00") && <label className="block"><input type="checkbox" checked={settings.transition} onChange={e => edit({ transition: e.target.checked })} /> Crăciun 2026 · cu zăpadă · până la 2 ianuarie 2027, 00:00</label>}
        {windows.map((w, i) => <div key={i} className="flex flex-wrap items-center gap-3 border-t border-purple-800/50 pt-3">
          <AssetPicker value={w.asset} set={asset => change(i, { asset })} />
          <label>Început <input className={field} type="date" value={w.start} onChange={e => change(i, { start: e.target.value })} /></label>
          <label>Prima zi fără logo <input className={field} type="date" value={w.end} onChange={e => change(i, { end: e.target.value })} /></label>
          <label><input type="checkbox" checked={w.annual} onChange={e => change(i, { annual: e.target.checked })} /> Anual</label>
          <label><input type="checkbox" checked={w.enabled} onChange={e => change(i, { enabled: e.target.checked })} /> {w.enabled ? "Activ" : "Ciornă"}</label>
          <button className="p-2 text-rose-200" onClick={() => edit({ windows: windows.filter((_, n) => n !== i) })}>Elimină</button>
        </div>)}
        <div className="flex flex-wrap items-center gap-3">
          <button className={button} onClick={() => edit({ windows: [...windows, { asset: "Logo", start: "", end: "", annual: false, enabled: false }] })}>Adaugă interval</button>
          <button className="rounded-lg bg-amber-400 px-4 py-2 font-bold text-purple-950" onClick={() => submit(false)}>Salvează logo-urile</button>
          {draft && <button className={button} onClick={() => { setDraft(undefined); setPreview(undefined); setError(""); }}>Renunță la modificări</button>}
          {saved && <span role="status">Calendar salvat.</span>}
        </div>
        {error && <p role="alert" className="text-rose-200">{error}</p>}
      </fieldset>
    </details>
  </section>;
}
