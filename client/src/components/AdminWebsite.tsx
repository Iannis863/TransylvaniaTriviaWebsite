import { logoUrl } from "@shared/logos";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Gift, Check, ChevronLeft, ChevronRight, LockKeyhole, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { t, useLanguage } from "@/lib/i18n";
import AdminLogos from "./AdminLogos";
import { displayVenue, prizeGiftIcon, renderCopy, type Bilingual, type Library, type Preset, type Section, type Venue } from "@shared/website";
import { prepareCustomEventLogo } from "@/lib/custom-event-logo";

type Api = (method: string, url: string, body?: unknown) => Promise<Library>;
function displayLibrary(data: Library): Library {
  return { ...data, presets: data.presets.map(preset => preset.section === "venue" ? {
    ...preset, value: displayVenue(preset.value),
    label: preset.id === "cincin" && preset.label === "CINCIN" ? "CinCin" : preset.label,
  } : preset) };
}
const url = "/api/admin/website";
const field = "mt-1 block w-full min-w-0 rounded-lg border border-purple-700/60 bg-[#10051e] p-2 text-sm text-white";
const button = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-purple-700/60 px-3 text-sm text-purple-100 hover:border-amber-400/60 active:scale-95 disabled:opacity-40";
const gold = "rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-purple-950 active:scale-95 disabled:opacity-50";
const sections: Record<Section, string> = { venue: "Locație", logo: "Logo", title: "Titlu", subtitle: "Subtitlu", prizes: "Premii" };

function Preview({ item, venue }: { item: Preset; venue: Venue }) {
  const language = useLanguage();
  switch (item.section) {
    case "venue": return <div><p className="font-heading text-2xl tracking-wide text-amber-300">{item.value.name}</p><p>{item.value.address}</p></div>;
    case "logo": return <img className="size-28 object-contain" src={item.value === "/logo-hero.webp" ? logoUrl("Logo") : item.value} alt={item.label} loading="lazy" />;
    case "title": return <p className="font-heading text-2xl tracking-wide text-gold-gradient">{renderCopy(item.value, venue, language)}</p>;
    case "subtitle": return <p>{renderCopy(item.value, venue, language).split(/(\*\*.+?\*\*)/g).map((text, i) => i % 2 ? <strong key={i}>{text.slice(2, -2)}</strong> : text)}</p>;
    case "prizes": return <div className="grid w-full grid-cols-3 gap-2">{item.value.map((prize, i) =>
      <div key={i} className="min-w-0 text-xs">
        {prize.image === prizeGiftIcon
          ? <Gift aria-hidden className="mx-auto mb-2 size-20 p-2 text-gray-200" />
          : <img src={prize.image} className="mx-auto mb-2 size-20 object-contain" loading="lazy" alt="" />}
        {renderCopy(prize.title, venue, language)}
      </div>)}</div>;
  }
}

async function prepare(file: File, logo: boolean) {
  if (file.size > 20 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error(t("Alege o imagine PNG, JPG sau WebP de maximum 20 MB."));
  if (file.type === "image/png" && logo) return (await prepareCustomEventLogo(file)).dataUrl;
  const source = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    let size = Math.min(logo ? 880 : 480, Math.max(source.width, source.height));
    while (size >= 1) {
      canvas.width = canvas.height = size;
      const scale = size / Math.max(source.width, source.height);
      const width = source.width * scale, height = source.height * scale;
      canvas.getContext("2d")!.drawImage(source, (size - width) / 2, (size - height) / 2, width, height);
      const data = canvas.toDataURL("image/png");
      if (data.length < 1250000) return data;
      size = Math.floor(size * .8);
    }
    throw new Error(t("Verifică textele și imaginile configurației."));
  } finally { source.close(); }
}

function Picture({ name, src, required, allowGift }: { name: string; src: string; required?: boolean; allowGift?: boolean }) {
  const [preview, setPreview] = useState("");
  const [useIcon, setUseIcon] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const image = useIcon ? prizeGiftIcon : preview || src;
  return <div className="min-w-0">
    <label className="block min-w-0">{t("Imagine")}
      <span className="flex items-center gap-3">
        {image === prizeGiftIcon
          ? <Gift aria-hidden className="size-16 shrink-0 p-2 text-gray-200" />
          : image && <img className="size-16 object-contain" alt="" src={image} />}
        <input className={field} type="file" name={name} required={required} disabled={useIcon} accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          setPreview(file ? URL.createObjectURL(file) : "");
        }} />
      </span>
    </label>
    {allowGift && src !== prizeGiftIcon && <label className="mt-2 flex items-center gap-2 text-xs">
      <input type="checkbox" name="useGiftIcon" checked={useIcon} onChange={event => setUseIcon(event.target.checked)} />
      {t("Folosește pictograma cadou")}
    </label>}
  </div>;
}

function CopyFields({ label, prefix, value, max }: { label: string; prefix: string; value: Bilingual; max: number }) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2">{(["ro", "en"] as const).map(lang =>
    <label key={lang} className="min-w-0">{label} · {lang.toUpperCase()}
      <textarea className={field} name={prefix + lang} rows={max > 120 ? 3 : 2} required={lang === "ro"} maxLength={max} defaultValue={value[lang]} />
    </label>)}</div>;
}

function Editor({ item, create, active, save, close }: {
  item: Preset; create: boolean; active: boolean; save: (input: unknown) => Promise<void>; close: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const copy = (prefix: string) => ({ ro: text(prefix + "ro"), en: text(prefix + "en") });
    const picture = async (name: string, original: string) => {
      const file = form.get(name);
      return file instanceof File && file.size ? prepare(file, item.section === "logo") : original;
    };
    setPending(true);
    setError("");
    try {
      let value: Preset["value"];
      if (item.section === "venue") value = { name: text("name"), short: text("short") || text("name"), address: text("address") };
      else if (item.section === "logo") value = await picture("image", item.value);
      else if (item.section === "prizes") {
        const prizes = [];
        for (const [i, prize] of item.value.entries()) prizes.push({
          image: i === 1 && form.has("useGiftIcon") ? prizeGiftIcon : await picture("image" + i, prize.image), title: copy("title" + i), description: copy("description" + i),
        });
        value = prizes;
      } else value = copy("text");
      await save({ action: "save", preset: { section: item.section, label: text("label"), id: create ? undefined : item.id, value } });
      close();
    } catch (e) { setError(e instanceof Error ? t(e.message) : t("Eroare server")); }
    finally { setPending(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !pending) close(); }}>
    <DialogContent aria-describedby={undefined} className="max-h-[85dvh] w-[94vw] max-w-2xl overflow-y-auto rounded-2xl border-purple-800 bg-[#10051e] p-5 text-purple-100">
      <DialogTitle className="pr-6 text-amber-300">{t(sections[item.section])} · {create ? t("Configurație nouă") : t("Editează")}</DialogTitle>
      <form className="grid min-w-0 gap-4 text-sm" onSubmit={submit}>
        <label>{t("Numele configurației")}<input className={field} name="label" required maxLength={80} defaultValue={create ? "" : item.label} /></label>
        {item.section === "venue" && <>
          <label>{t("Numele locației")}<input className={field} name="name" required maxLength={100} defaultValue={create ? "" : item.value.name} /></label>
          <label>{t("Nume scurt pentru titlu")}<input name="short" className={field} maxLength={48} defaultValue={create ? "" : item.value.short} /></label>
          <label>{t("Adresa completă")}<input className={field} name="address" required maxLength={240} defaultValue={create ? "" : item.value.address} /></label>
        </>}
        {item.section === "logo" && <Picture src={create ? "" : item.value} name="image" required={create} />}
        {(item.section === "title" || item.section === "subtitle" || item.section === "prizes") &&
          <p className="text-xs text-purple-300">{t("Folosește {location} pentru locația activă. Dacă lași câmpul EN gol, apare textul în română.")}</p>}
        {item.section === "subtitle" && <p className="text-xs text-purple-300">{t("Scrie **text** pentru a-l evidenția.")}</p>}
        {(item.section === "title" || item.section === "subtitle") && <CopyFields label={t(sections[item.section])} prefix="text" value={item.value} max={item.section === "title" ? 100 : 320} />}
        {item.section === "prizes" && item.value.map((prize, i) => <fieldset className="min-w-0 space-y-3 border-t border-purple-800 pt-2" key={i}>
          <legend className="pr-3 font-semibold text-amber-300">{t("Locul {0}", [i + 1])}</legend>
          <Picture src={prize.image} name={"image" + i} allowGift={i === 1} />
          <CopyFields label={t("Premiu")} prefix={"title" + i} value={prize.title} max={120} />
          <CopyFields label={t("Descriere")} prefix={"description" + i} value={prize.description} max={600} />
        </fieldset>)}
        {(item.section === "prizes" || item.section === "logo") && <p className="text-xs text-purple-300">PNG, JPG, WebP · max. 20 MB</p>}
        {error && <p role="alert" className="text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={button} disabled={pending} onClick={close}>{t("Anulează")}</button>
          <button className={gold} disabled={pending}>{pending ? t("Se salvează…") : active && item.section !== "subtitle" && !create ? t("Salvează pe site") : t("Salvează configurația")}</button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}

function Picker({ section, library, venue, change, busy }: {
  section: Section; library: Library; venue: Venue; change: (command: unknown) => Promise<Library>; busy: boolean;
}) {
  const items = library.presets.filter(item => item.section === section);
  const selected = library.selected[section];
  const [visible, setVisible] = useState(selected);
  const [edit, setEdit] = useState<"new" | "edit" | null>(null);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const item = items.find(p => p.id === visible) ?? items.find(p => p.id === selected)!;
  const index = items.indexOf(item);
  const currentIndex = useRef(index);
  useLayoutEffect(() => { currentIndex.current = index; }, [index]);
  const active = selected === item.id;
  const name = t(sections[section]);

  // Native snapping keeps swipes interruptible and preserves vertical page scrolling.
  useLayoutEffect(() => {
    const track = ref.current!;
    const position = () => { track.scrollLeft = track.clientWidth * currentIndex.current; };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(track);
    return () => observer.disconnect();
  }, [items.length, edit, library.revision]);

  function step(direction: number) {
    const track = ref.current!;
    track.scrollTo({ left: (index + direction) * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  async function mutate(action: "select" | "delete") {
    if (action === "delete" && !window.confirm(t("Ștergi configurația „{0}”?", [item.label]))) return;
    try {
      setError("");
      await change({ action, id: item.id });
      if (action === "delete") setVisible(selected);
    } catch (e) { setError(e instanceof Error ? e.message : t("Eroare server")); }
  }
  return <section aria-label={name} className="flex min-w-0 flex-col gap-3 rounded-xl border border-purple-800/40 bg-purple-950/20 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold text-white">{name}</h3>
      {section === "subtitle" && <span className="text-xs text-purple-300">{t("Inactiv pe pagina principală")}</span>}
      <button className={button} disabled={busy} onClick={() => setEdit("new")}><Plus className="size-4" />{t("Adaugă")}</button>
    </div>
    <div className="flex flex-1 items-center gap-1">
      {items.length > 1 && <button className="grid size-10 shrink-0 place-items-center rounded-full text-amber-300 hover:bg-purple-800/40 disabled:opacity-30" disabled={!index} aria-label={t("Configurația anterioară")} onClick={() => step(-1)}><ChevronLeft /></button>}
      <div ref={ref} className="flex w-full min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-lg bg-black/20 [scrollbar-width:none]"
        onScroll={e => { const el = e.currentTarget; const next = items[Math.round(el.scrollLeft / el.clientWidth)]; if (next) setVisible(next.id); }}>
        {items.map(p => <div key={p.id} aria-hidden={p !== item} className="flex min-h-32 w-full shrink-0 snap-center items-center justify-center break-words p-3 text-center text-sm text-purple-100 [overflow-wrap:anywhere]">
          <Preview item={p} venue={venue} />
        </div>)}
      </div>
      {items.length > 1 && <button className="grid size-10 shrink-0 place-items-center rounded-full text-amber-300 hover:bg-purple-800/40 disabled:opacity-30" disabled={index === items.length - 1} aria-label={t("Configurația următoare")} onClick={() => step(1)}><ChevronRight /></button>}
    </div>
    <div aria-live="polite" className="flex items-center gap-2 text-sm text-purple-200"><span className="min-w-0 flex-1 break-words">{item.label}</span>
      {active && section !== "subtitle" && <span className="inline-flex items-center gap-1 text-xs text-emerald-300"><Check className="size-4" />{section === "logo" && item.value === "/logo-hero.webp" ? "Presetare" : t("Pe site")}</span>}
      <span className="text-xs tabular-nums text-purple-300">{index + 1} / {items.length}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      {!active && <button className={gold} disabled={busy} onClick={() => mutate("select")}>{t("Activează")}</button>}
      <button className={button} disabled={busy} onClick={() => setEdit("edit")}>{t("Editează")}</button>
      {!active && <button aria-label={t("Șterge")} className={button + " ml-auto text-red-300"} disabled={busy} onClick={() => mutate("delete")}><Trash2 className="size-4" /></button>}
    </div>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {edit && <Editor item={item} active={active} create={edit === "new"} close={() => setEdit(null)}
      save={async input => {
        const next = await change(input);
        if (edit === "new") setVisible(next.presets[next.presets.length - 1].id);
      }} />}
  </section>;
}

export default function AdminWebsite({ api }: { api: Api }) {
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let current = true;
    setError("");
    api("GET", url).then(data => { if (current) setLibrary(displayLibrary(data)); }).catch(e => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [api, reload]);
  if (error) return <div role="alert" className="text-red-200">{error} <button className={button} onClick={() => setReload(x => x + 1)}>{t("Reîncearcă")}</button></div>;
  if (!library) return <p role="status">{t("Se încarcă…")}</p>;
  const venue = library.presets.find(item => item.id === library.selected.venue)!.value as Venue;
  async function change(input: unknown) {
    setBusy(true);
    try {
      const updated = await api("POST", url, { ...(input as object), revision: library!.revision });
      setLibrary(displayLibrary(updated));
      return updated;
    } finally { setBusy(false); }
  }
  return <div className="space-y-4 pb-20">
    <h2 className="text-xl font-bold text-white">Website</h2>
    <AdminLogos api={api} preset={library.presets.find(item => item.section === "logo" && item.id === library.selected.logo)?.value as string} />
    <p className="text-sm text-purple-200">{t("Glisează pentru previzualizare. Apasă „Activează” pentru a publica. Locația se schimbă peste tot, inclusiv în emailurile noi ale quizului săptămânal.")}</p>
    <div className="grid gap-4 md:grid-cols-2">
      {(Object.keys(sections) as Section[]).map(section => <Picker key={section} section={section} library={library} venue={venue} busy={busy} change={change} />)}
      <section className="space-y-3 rounded-xl border border-purple-800/40 bg-purple-950/20 p-4 text-sm text-purple-200">
        <h3 className="flex items-center gap-2 text-base font-semibold text-white"><LockKeyhole className="size-4 text-amber-300" />{t("Secțiuni fixe")}</h3>
        <p>{t("Numărătoarea inversă, data și ora urmează ediția curentă. Calendarul preia datele din „Sezoane & Ediții”.")}</p>
        <p>{t("Taxa, locurile, înscrierile, grila de start, jocurile, clasamentul și regulile își păstrează funcțiile actuale.")}</p>
      </section>
    </div>
  </div>;
}
