import { useState, type FormEvent } from "react";
import { defaultRules, validThresholds, type CapacityRules, type CapacitySetting } from "@shared/booking";
import { t } from "@/lib/i18n";

interface Props {
  seasonRules?: CapacityRules;
  edition?: { capacity: CapacitySetting; maxTeams: number; registeredCount: number };
  onSave: (value: CapacityRules | CapacitySetting) => Promise<void>;
}

const field = "mt-1 block w-full min-w-0 rounded-lg border border-purple-700/60 bg-[#10051e] p-2 text-sm text-white";

export default function AdminCapacity({ seasonRules = defaultRules, edition, onSave }: Props) {
  const [mode, setMode] = useState(edition?.capacity.mode ?? "custom");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const rules = (edition && edition.capacity.mode !== "season" && edition.capacity.rules) || seasonRules;
  const fields: [keyof CapacityRules, string][] = [
    ["initial", t("Capacitate inițială")], ["secondAt", t("Pragul pentru etapa 2")],
    ["second", t("Capacitate în etapa 2")], ["thirdAt", t("Pragul pentru etapa 3")],
    ["third", t("Capacitate în etapa 3")],
  ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    let value: CapacityRules | CapacitySetting;
    if (mode === "custom") {
      const next = { ...rules };
      for (const [key] of fields) next[key] = Number(data.get(key));
      if (!validThresholds(next)) {
        setError(t("Capacitățile și pragurile trebuie să crească. Fiecare prag poate fi cel mult egal cu limita etapei anterioare."));
        return;
      }
      value = edition ? { mode, rules: next } : next;
    } else if (mode === "fixed") value = { mode, maxTeams: Number(data.get("maxTeams")) };
    else value = { mode };
    setSaving(true);
    try { await onSave(value); }
    catch (err) { setError(err instanceof Error ? t(err.message) : t("Eroare server")); }
    finally { setSaving(false); }
  }

  return (
    <form className="space-y-3 text-sm text-purple-200" onSubmit={submit} onChange={() => setError("")}>
      {edition ? (
        <label className="block max-w-sm">{t("Capacitatea ediției")}
          <select className={field} value={mode} onChange={e => setMode(e.target.value as CapacitySetting["mode"])}>
            <option value="season">{t("Preia valorile sezonului")}</option>
            <option value="custom">{t("Praguri proprii ediției")}</option>
            <option value="fixed">{t("Capacitate fixă")}</option>
          </select>
        </label>
      ) : <p>{t("Se aplică edițiilor existente și viitoare care folosesc valorile sezonului.")}</p>}
      {mode === "season" && <p>{t("Inițial {0} locuri. La {1} echipe acceptate, limita devine {2}. La {3} echipe, devine {4}.",
        [seasonRules.initial, seasonRules.secondAt, seasonRules.second, seasonRules.thirdAt, seasonRules.third])}</p>}
      {mode === "fixed" && <label className="block max-w-xs">{t("Număr maxim de echipe")}
        <input className={field} name="maxTeams" type="number" min={Math.max(1, edition?.registeredCount ?? 0)} max={1000} defaultValue={edition?.maxTeams} required />
      </label>}
      {mode === "custom" && <>
        <p className="text-xs text-purple-300">{t("La fiecare prag, numărul de echipe acceptate declanșează creșterea capacității.")}</p>
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-5">
          {fields.map(([key, label]) => <label key={key} className={key === "initial" ? "col-span-2 md:col-span-1" : ""}>{label}
            <input className={field} name={key} type="number" min={1} max={1000} defaultValue={rules[key]} required />
          </label>)}
        </div>
      </>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {(!edition || mode !== "season" || edition.capacity.mode !== "season") &&
        <button disabled={saving} className="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-purple-950 disabled:opacity-50">
          {edition ? t("Salvează capacitatea ediției") : t("Salvează capacitatea sezonului")}
        </button>}
    </form>
  );
}
