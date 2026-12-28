import AdminAcquisition from "@/components/AdminAcquisition";
import { reservationLabels } from "@shared/booking";
import AdminWebsite from "@/components/AdminWebsite";
import AdminCapacity from "@/components/AdminCapacity";
import type { CapacityRules, CapacitySetting } from "@shared/booking";
import AdminGames from "@/components/AdminGames";
import { bucharestDateTimeInput } from "@shared/custom-events";
import { bucharestParts } from "@shared/event-time";
import AdminLeaderboard from "@/components/AdminLeaderboard";
import AdminCustomEvents from "@/components/AdminCustomEvents";
import { locale, setLanguage, t } from "@/lib/i18n";
import LanguageToggle from "@/components/LanguageToggle";
import { lazy, Suspense } from "react";
const AdminChristmas = lazy(() => import("@/components/AdminChristmas"));
import AdminEmails from "@/components/AdminEmails";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  ChartColumn, Globe, Gamepad2, Shield, LogOut, ChevronDown, ChevronUp, Edit2, Trash2,
  Save, X, Users, Calendar, RefreshCw, CheckCircle, AlertCircle, Crown
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// ─── Types ───────────────────────────────────────────────────────────────────
interface Registration {
  id: string;
  teamName: string;
  captainName: string;
  email: string;
  phoneNumber: string | null;
  memberCount: number;
  registeredAt: string;
  status: "CONFIRMED" | "WAITLISTED";
  teamId: string | null;
}

interface Edition {
  cancelled?: boolean;
  upcoming: boolean;
  linkedWeek: number | null;
  weekConflict: boolean;
  gameWeekIndex?: number | null;
  suggestedWeek: number;
  id: string;
  seasonNumber: number;
  editionNumber: number;
  theme: string;
  secretClue: string;
  waitlistCount: number;
  formattedDate: string;
  eventDate: string;
  secretClueEn: string;
  maxTeams: number;
  capacity: CapacitySetting;
  registeredCount: number;
  registrations: Registration[];
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar: string;
  teamId: string | null;
  phoneNumber?: string | null;
}

interface Team {
  id: string;
  name: string;
  tagline: string | null;
  score: number;
  inviteCode: string;
}

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({ msg, ok }: { msg: string; ok: boolean }) {
  return (
    <div role={ok ? "status" : "alert"} className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-2xl text-sm font-medium transition-all
      ${ok ? "bg-emerald-900 border border-emerald-500/50 text-emerald-200" : "bg-red-900 border border-red-500/50 text-red-200"}`}>
      {ok ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <AlertCircle className="w-4 h-4 text-red-400" />}
      {t(msg)}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AdminPanel() {
  const [password, setPassword] = useState("");
  const [inputPw, setInputPw] = useState("");
  const [authError, setAuthError] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isAuthed, setIsAuthed] = useState(false);
  const [activeTab, setActiveTab] = useState<"editions" | "teams" | "acquisition" | "website" | "games" | "emails">("editions");

  const [previewWeek, setPreviewWeek] = useState<number>();
  const [jumpTo, setJumpTo] = useState<string>();
  // Editions state
  const [seasons, setSeasons] = useState<{number: number; name: string; startYear: number; years: string; capacityRules?: CapacityRules}[]>([]);
  const [selected, setSelected] = useState(1);
  const season = seasons.find(item => item.number === selected);
  const [view, setView] = useState<"regular" | "special" | "scores">("regular");
  const [savingCalendar, setSavingCalendar] = useState(false);
  const [editions, setEditions] = useState<Edition[]>([]);
  const [expandedEdition, setExpandedEdition] = useState<string | null>(null);
  const [editingClue, setEditingClue] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [savingClueId, setSavingClueId] = useState<string | null>(null);
  const [editingReg, setEditingReg] = useState<Registration | null>(null);
  const [regDraft, setRegDraft] = useState<Partial<Registration>>({});

  // Teams state
  const [teams, setTeams] = useState<Team[]>([]);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [teamDraft, setTeamDraft] = useState<Partial<Team>>({});


  const [savingEdit, setSavingEdit] = useState(false);

  // Loading & toast
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  // Custom Confirm Dialog
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    action: (() => void) | null;
    title: string;
    description: string;
  }>({ isOpen: false, action: null, title: "", description: "" });

  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const latestLoad = useRef(0);
  const showToast = useCallback((msg: string, ok = true) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, ok });
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);
  useEffect(() => () => { clearTimeout(toastTimer.current); ++latestLoad.current; }, []);

  // ─── API helper ─────────────────────────────────────────────────────────────
  const api = useCallback(async (method: string, path: string, body?: unknown) => {
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json", "X-Admin-Password": password },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!data) throw new Error(t("Serverul nu a răspuns în formatul așteptat. Repornește serverul local și reîncarcă pagina."));
    if (!res.ok) throw new Error(t(data.message || "Eroare server"));
    return data;
  }, [password]);

  // ─── Login ───────────────────────────────────────────────────────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn || !inputPw) return;
    setAuthError("");
    setIsLoggingIn(true);
    try {
      const response = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "X-Admin-Password": inputPw },
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        setAuthError(response.status === 401 ? "Parolă incorectă. Încearcă din nou."
          : response.status === 429 ? "Prea multe cereri. Încearcă mai târziu."
          : failure?.message || "Nu s-a putut realiza conexiunea");
        return;
      }
      if ((await response.json()).ok !== true) throw new Error("Invalid login response");
      setPassword(inputPw);
      setInputPw("");
      setIsAuthed(true);
    } catch {
      setAuthError("Nu s-a putut realiza conexiunea");
    } finally { setIsLoggingIn(false); }
  };

  // ─── Load data ───────────────────────────────────────────────────────────────
  const loadEditions = useCallback(async () => {
    const request = ++latestLoad.current;
    setLoading(true);
    try {
      const [data, list] = await Promise.all([api("GET", "/api/admin/editions"), api("GET", "/api/admin/seasons")]);
      if (request === latestLoad.current) { setEditions(data.map((ed: Edition) => ({ ...ed, capacity: ed.capacity ?? { mode: "season" } }))); setSeasons(list); }
    } catch (e: any) { if (request === latestLoad.current) showToast(e.message, false); }
    finally { if (request === latestLoad.current) setLoading(false); }
  }, [api, showToast]);

  useEffect(() => {
    if (!jumpTo || loading || activeTab !== "editions") return;
    const target = document.getElementById("edition-" + jumpTo);
    if (target) { target.scrollIntoView({ block: "start" }); setJumpTo(undefined); }
  }, [jumpTo, loading, activeTab, editions]);

  const loadTeams = useCallback(async () => {
    const request = ++latestLoad.current;
    setLoading(true);
    try {
      const { teams: data, users: people } = await api("GET", "/api/admin/teams?directory=1");
      if (request === latestLoad.current) { setTeams(data); setUsers(people); }
    } catch (e: any) { if (request === latestLoad.current) showToast(e.message, false); }
    finally { if (request === latestLoad.current) setLoading(false); }
  }, [api, showToast]);

  const [users, setUsers] = useState<TeamMember[]>([]);
  const saveCalendar = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setSavingCalendar(true);
    try {
      const result = await api("POST", "/api/admin/seasons", { ...values, startYear: Number(values.startYear), season: selected });
      setSelected(result.number);
      if (result.id) setExpandedEdition(result.id);
      if (values.action !== "date") form.reset();
      await loadEditions();
      showToast(t("Calendar salvat"));
    } catch (error: any) { showToast(t(error.message), false); }
    finally { setSavingCalendar(false); }
  };
  const field = "min-w-0 w-full rounded-lg border border-purple-700/60 bg-[#10051e] p-2 text-sm text-white [color-scheme:dark]";
  const saveButton = "rounded-lg bg-amber-400 text-purple-950 font-semibold px-4 py-2 text-sm disabled:opacity-50";
  useEffect(() => {
    if (!isAuthed || location.pathname === "/admin/inchidere-2026") return;
    if (activeTab === "editions") loadEditions();
    else if (activeTab === "teams") loadTeams();
  }, [isAuthed, activeTab, loadEditions, loadTeams]);

  const saveCapacity = async (target: string, value: CapacityRules | CapacitySetting) => {
    await api("PATCH", `/api/admin/${target}/capacity`, value);
    await loadEditions();
    showToast(t("Capacitate actualizată"));
  };

  const saveClue = async (editionId: string) => {
    setSavingClueId(editionId);
    try {
      const edition = editions.find(item => item.id === editionId)!;
      await api("PATCH", `/api/admin/editions/${editionId}/clue`, { clue: editingClue[editionId] ?? edition.secretClue, clueEn: editingClue[`${editionId}:en`] ?? edition.secretClueEn });
      setEditingClue(values => { const next = { ...values }; delete next[editionId]; delete next[`${editionId}:en`]; return next; });
      await loadEditions(); showToast(t("Indiciul rundei 4 a fost salvat"));
    } catch (error: any) { showToast(error.message, false); }
    finally { setSavingClueId(null); }
  };
  const approveRegistration = async (id: string) => {
    setApprovingId(id);
    try {
      await api("POST", `/api/admin/registrations/${id}/approve`);
      await loadEditions(); showToast(t("Echipă acceptată. Confirmarea este în coada de emailuri."));
    } catch (error: any) { showToast(error.message, false); }
    finally { setApprovingId(null); }
  };

  // ─── Registration actions ────────────────────────────────────────────────────
  const deleteReg = async (id: string) => {
    setConfirmDialog({
      isOpen: true,
      title: t("Ștergi această înregistrare?"),
      description: t("Echipa va fi eliminată din această ediție. O masă eliberată revine automat primei echipe eligibile."),
      action: async () => {
        try {
          await api("DELETE", `/api/admin/registrations/${id}`);
          showToast(t("Rezervarea a fost anulată."));
          await loadEditions();
        } catch (e: any) { showToast(e.message, false); }
      }
    });
  };

  const saveReg = async () => {
    if (!editingReg || savingEdit) return;
    if (!Number.isInteger(regDraft.memberCount) || regDraft.memberCount! < 1 || regDraft.memberCount! > 6) { showToast(t("Valoare invalidă"), false); return; }
    setSavingEdit(true);
    try {
      const updated = await api("PATCH", `/api/admin/registrations/${editingReg.id}`, regDraft);
      showToast(t("Înregistrare actualizată"));
      setEditions(eds => eds.map(ed => ({
        ...ed,
        registrations: ed.registrations.map(r => r.id === editingReg.id ? { ...r, ...updated } : r),
      })));
      setEditingReg(null);
    } catch (e: any) { showToast(e.message, false); }
    finally { setSavingEdit(false); }
  };

  // ─── Team actions ─────────────────────────────────────────────────────────────
  const saveTeam = async () => {
    if (!editingTeam || savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await api("PATCH", `/api/admin/teams/${editingTeam.id}`, teamDraft);
      showToast(t("Echipă actualizată"));
      setTeams(ts => ts.map(t => t.id === editingTeam.id ? { ...t, ...updated } : t));
      setEditingTeam(null);
    } catch (e: any) { showToast(e.message, false); }
    finally { setSavingEdit(false); }
  };

  const deleteTeam = async (id: string) => {
    setConfirmDialog({
      isOpen: true,
      title: t("Ștergi această echipă?"),
      description: t("Toate datele echipei, membrii (vor fi eliminați din echipă) și înregistrările asociate vor fi afectate. Ești sigur?"),
      action: async () => {
        try {
          await api("DELETE", `/api/admin/teams/${id}`);
          showToast(t("Echipă ștearsă"));
          await loadTeams();
        } catch (e: any) { showToast(e.message, false); }
      }
    });
  };

  const deleteUser = async (id: string) => {
    setConfirmDialog({
      isOpen: true,
      title: t("Ștergi acest utilizator?"),
      description: t("Utilizatorul va fi șters definitiv și va fi eliminat din echipa sa (dacă are una). Ești sigur?"),
      action: async () => {
        try {
          await api("DELETE", `/api/admin/users/${id}`);
          showToast(t("Utilizator șters"));
          await loadTeams();
        } catch (e: any) { showToast(e.message, false); }
      }
    });
  };

  const userRows = (teamId: string | null) => users.filter(u => (u.teamId ?? null) === teamId).map(u => (
                <div key={u.id} className="rounded-xl border border-purple-800/40 bg-[#120722]/80 px-5 py-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                    <h3 className="font-bold text-amber-100 flex items-center gap-2">
                      <span className="min-w-0">{u.name}</span>
                      {u.role === "TEAM_LEADER" && <Crown className="w-3.5 h-3.5 shrink-0 text-amber-400" />}
                    </h3>
                    <div className="text-xs text-purple-300 mt-1 break-all">{u.email} {u.phoneNumber ? `• ${u.phoneNumber}` : ""}</div>
                    <div className="break-all text-[10px] text-purple-400/60 mt-1 font-mono">ID: {u.id}  {t("• Echipa ID:")} {u.teamId || t("Niciuna")}</div>
                  </div>
                  <div className="flex gap-2 w-full md:w-auto">
                    <button
                      onClick={() => deleteUser(u.id)}
                      className="w-full md:w-auto bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs px-4 py-2 rounded-lg transition-colors border border-red-500/20 flex items-center justify-center gap-1.5"
                    >
                      <X className="w-3.5 h-3.5" />  {t("Șterge")} </button>
                  </div>
                </div>
  ));

  // ─── Login screen ─────────────────────────────────────────────────────────────
  if (!isAuthed) {
    return (
      <div className="min-h-screen bg-[#07020d] flex items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-full bg-amber-400/10 border border-amber-400/30 flex items-center justify-center mx-auto mb-4">
              <Shield className="w-7 h-7 text-amber-400" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-wide">{t("Panou de administrare")}</h1>
            <p className="text-purple-300/60 text-sm mt-1">{t("Transilvania Trivia · Acces Restricționat")}</p>
          </div>
          <form onSubmit={handleLogin} className="bg-purple-950/40 rounded-2xl border border-purple-800/40 p-6 space-y-4">
            <div>
              <label htmlFor="admin-password" className="text-xs text-purple-300/70 font-medium block mb-1.5">{t("Parolă de Administrator")}</label>
              <input
                id="admin-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={1024}
                disabled={isLoggingIn}
                value={inputPw}
                onChange={e => setInputPw(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-purple-950/60 border border-purple-700/50 rounded-lg px-3 py-2.5 text-white text-sm outline-none focus:border-amber-400/60 transition-colors placeholder:text-purple-500"
                autoFocus
              />
            </div>
            {authError && <p role="alert" className="text-red-400 text-xs">{t(authError)}</p>}
            <button
              type="submit"
              disabled={isLoggingIn || !inputPw}
              aria-busy={isLoggingIn}
              className="w-full bg-amber-400 hover:bg-amber-300 text-purple-950 font-bold rounded-lg py-2.5 text-sm transition-colors disabled:opacity-60 disabled:cursor-wait"
            >
               {isLoggingIn ? t("Se încarcă…") : t("Autentifică-te")} </button>
          </form>
          <a href="/" className="mt-5 block text-center text-sm text-purple-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400">{t("Înapoi la Eveniment")}</a>
        </div>
      </div>
    );
  }

  if (location.pathname === "/admin/inchidere-2026") return (
    <main className="min-h-screen bg-[#07020d] p-5">
      <div className="mx-auto max-w-4xl">
        <a href="/admin" className="text-amber-300 underline">Înapoi la administrare</a>
        <Suspense fallback="Se încarcă…"><AdminChristmas api={api} /></Suspense>
      </div>
    </main>
  );

  // ─── Dashboard ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#07020d] text-white">
      {toast && <Toast msg={toast.msg} ok={toast.ok} />}

      <LanguageToggle />
      {/* Header */}
      <header className="border-b border-purple-800/40 bg-[#0c0317]/80 backdrop-blur-xl px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Shield className="w-5 h-5 text-amber-400" />
          <span className="font-bold text-white tracking-wide">{t("Panou de administrare")}</span>
          <span className="text-purple-400/60 text-xs">· Transilvania Trivia</span>
        </div>
        <button
          onClick={() => { ++latestLoad.current; setLanguage("ro"); setIsAuthed(false); setPassword(""); setEditions([]); setTeams([]); setUsers([]); setEditingReg(null); setEditingTeam(null); }}
          className="flex items-center gap-1.5 text-purple-400 hover:text-red-400 text-xs transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />  {t("Ieșire")} </button>
      </header>

      {/* Tabs */}
      <div className="border-b border-purple-800/30 px-6 flex gap-1 pt-4 overflow-x-auto whitespace-nowrap">
        {(["editions", "teams", "acquisition", "website", "emails", "games"] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-t-lg text-sm font-medium transition-colors ${
              activeTab === tab
                ? "bg-amber-400 text-purple-950"
                : "text-purple-300/70 hover:text-white"
            }`}
          >
            {tab === "editions" ? (
              <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" />{t("Sezoane & Ediții")}</span>
            ) : tab === "teams" ? (
              <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5" />{t("Echipe & Concurenți")}</span>
            ) : tab === "acquisition" ? (
              <span className="flex items-center gap-1.5"><ChartColumn className="h-3.5 w-3.5" />{t("Surse de înscriere")}</span>
            ) : tab === "website" ? (
              <span className="flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" />Website</span>
            ) : tab === "emails" ? (
              <span>{t("Emailuri")}</span>
            ) : (
              <span className="flex items-center gap-1.5"><Gamepad2 className="w-3.5 h-3.5" />{t("Jocuri")}</span>
            )}
          </button>
        ))}
        {(activeTab === "editions" || activeTab === "teams") && <button
          onClick={() => activeTab === "editions" ? loadEditions() : loadTeams()}
          className="ml-auto mb-1 flex items-center gap-1 text-purple-400 hover:text-white text-xs transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />  {t("Reîncarcă")} </button>}
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-3">

        {activeTab === "acquisition" && <AdminAcquisition api={api} />}
        {activeTab === "website" && <AdminWebsite api={api} />}
        {activeTab === "emails" && <AdminEmails api={api} />}
        {activeTab === "editions" && <>
          <div className="flex flex-wrap gap-2">
            {(["regular", "special"] as const).map(item => <button key={item} className={view === item || (view === "scores" && item === "regular") ? saveButton : "text-purple-200 px-4 py-2 text-sm"} onClick={() => setView(item)}>
              {item === "regular" ? t("Sezoane") : t("Evenimente speciale")}
            </button>)}
          </div>
          {view === "special" ? <AdminCustomEvents api={api} /> : <>
            <div className="space-y-4 rounded-xl border border-purple-800/40 bg-purple-950/20 p-4 text-sm text-purple-200">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-48"><label htmlFor="admin-season">{t("Sezon")}</label>
                  <select id="admin-season" className={field} value={selected} onChange={e => setSelected(Number(e.target.value))}>
                    {seasons.map(item => <option key={item.number} value={item.number}>S{item.number} · {item.number <= 2 ? t("Sezonul") + " " + item.number : item.name} · {item.years}</option>)}
                  </select>
                </div>
                <button className="rounded-lg border border-purple-600 px-4 py-2" onClick={() => setView(view === "scores" ? "regular" : "scores")}>{view === "scores" ? t("Ediții") : t("Clasament")}</button>
              </div>
              {view === "regular" && <>
                <details><summary className="cursor-pointer text-amber-300">{t("Creează sezon")}</summary>
                  <form onSubmit={saveCalendar} className="mt-3 grid gap-3 sm:grid-cols-[1fr_10rem_auto] items-end">
                    <input type="hidden" name="action" value="season" />
                    <label>{t("Numele sezonului")}<input className={field} name="name" required maxLength={100} /></label>
                    <label>{t("Anul de început al sezonului")}<input className={field} type="number" defaultValue={bucharestParts(new Date()).year} min={2026} max={2100} required name="startYear" /></label>
                    <button className={saveButton} disabled={savingCalendar}>{t("Creează sezon")}</button>
                  </form>
                </details>
                {season && <details key={`capacity-${selected}`} className="space-y-3">
                  <summary className="cursor-pointer text-amber-300">{t("Capacitatea sezonului")}</summary>
                  <AdminCapacity key={JSON.stringify(season.capacityRules)} seasonRules={season.capacityRules}
                    onSave={value => saveCapacity(`seasons/${selected}`, value)} />
                </details>}
                <details key={selected}><summary className="cursor-pointer text-amber-300">{t("Adaugă ediție")}</summary>
                  <form onSubmit={saveCalendar} className="mt-3 grid gap-3 sm:grid-cols-2 items-end">
                    <input type="hidden" name="action" value="edition" />
                    <label className="sm:col-span-2">{t("Data și ora în România")}<input className={field} type="datetime-local" name="date" required /></label>
                    <label>{t("Indiciu în română")}<textarea className={field} name="clue" maxLength={2000} /></label>
                    <label>{t("Indiciu în engleză")}<textarea className={field} name="clueEn" maxLength={2000} /></label>
                    <button className={saveButton} disabled={savingCalendar || !season}>{t("Adaugă ediție")}</button>
                  </form>
                </details>
              </>}
            </div>
            {view === "scores" && season && <AdminLeaderboard key={selected} api={api} password={password} selected={season} />}
          </>}
        </>}
        {activeTab === "editions" && view === "regular" && (
          <>
            {loading && <p className="text-purple-400/60 text-sm text-center py-8">{t("Se încarcă edițiile...")}</p>}
            {editions.filter(ed => ed.seasonNumber === selected).map(ed => {
              const isExpanded = expandedEdition === ed.id;
              const isFull = ed.registeredCount >= ed.maxTeams;
              return (
                <div key={ed.id} id={"edition-" + ed.id} className={"scroll-mt-24 rounded-xl border overflow-hidden " +
                  (ed.upcoming ? "border-amber-400 bg-amber-400/5" : "border-purple-800/40 bg-purple-950/20")}>
                  {/* Edition header */}
                  <button
                    className="w-full flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-purple-900/20 transition-colors text-left"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedEdition(isExpanded ? null : ed.id)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold text-amber-400/80 tracking-widest uppercase">
                          S{ed.seasonNumber} · E{ed.editionNumber}
                        </span>
                        {ed.upcoming && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-purple-950">{t("Urmează")}</span>}
                        <span className="text-sm font-medium text-white truncate">{t("Runda 4:")} {ed.secretClue || t("Indiciu nesetat")}</span>
                      </div>
                      <p className="text-xs text-purple-300/60 mt-0.5">{new Date(ed.eventDate).toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        isFull ? "bg-red-900/50 text-red-300" : "bg-emerald-900/40 text-emerald-300"
                      }`}>
                        {ed.registeredCount}/{ed.maxTeams}  {t("acceptate ·")} {ed.waitlistCount}  {t("în așteptare")} </span>
                      {isExpanded ? <ChevronUp className="w-4 h-4 text-purple-400" /> : <ChevronDown className="w-4 h-4 text-purple-400" />}
                    </div>
                  </button>

                  <div className="px-4 pb-3 text-xs text-purple-200">
                    {ed.linkedWeek != null ? <button className="underline hover:text-amber-300" onClick={() => {
                      setPreviewWeek(ed.linkedWeek!); setActiveTab("games"); window.scrollTo(0,0);
                    }}>{t("Săptămâna jocurilor")} · {ed.linkedWeek} ↗</button> :
                      ed.weekConflict ? <span className="text-amber-300">{t("Verifică legăturile edițiilor")}</span> : t("Fără legătură")}
                  </div>
                  {/* Expanded content */}
                  {isExpanded && (
                    <div className="border-t border-purple-800/30 px-4 py-4 space-y-4">
                      <div className="space-y-2">
                        <form className="flex flex-wrap items-end gap-3 pb-3 text-purple-200 text-sm" onSubmit={saveCalendar} key={ed.eventDate}>
                          <input type="hidden" name="action" value="date" /><input type="hidden" name="id" value={ed.id} />
                          <label>{t("Data și ora în România")}<input className={field} type="datetime-local" name="date" required defaultValue={bucharestDateTimeInput(ed.eventDate)} /></label>
                          <button disabled={savingCalendar} className={saveButton}>{t("Salvează data")}</button>
                        </form>
                        <label className="block text-sm text-purple-200">{t("Săptămâna jocurilor")}
                          <select disabled={savingCalendar} className={field} value={ed.gameWeekIndex === undefined ? "auto" : ed.gameWeekIndex ?? "none"}
                            onChange={async event => {
                              const value = event.target.value;
                              setSavingCalendar(true);
                              try {
                                await api("PATCH", "/api/admin/editions/" + ed.id + "/game-week",
                                  { index: value === "auto" ? value : value === "none" ? null : Number(value) });
                                await loadEditions();
                                showToast(t("Calendar salvat"));
                              } catch (error: any) { showToast(t(error.message), false); }
                              finally { setSavingCalendar(false); }
                            }}>
                            <option value="auto">{t("Automat")}</option>
                            <option value="none">{t("Fără legătură")}</option>
                            {Array.from(new Set([ed.suggestedWeek-1, ed.suggestedWeek, ed.suggestedWeek+1, ed.gameWeekIndex ?? -1]))
                              .filter(i => i >= 0).map(i => <option key={i} value={i}>{t("Săptămâna")} {i}</option>)}
                          </select>
                        </label>
                        <label htmlFor={`clue-${ed.id}`} className="text-sm text-amber-300 font-semibold">{t("Indiciu în română")}</label>
                        <textarea id={`clue-${ed.id}`} rows={3} maxLength={2000} value={editingClue[ed.id] ?? ed.secretClue ?? ""}
                          onChange={event => setEditingClue(values => ({ ...values, [ed.id]: event.target.value }))}
                          className="w-full rounded-lg bg-purple-950/60 border border-purple-700/50 p-3 text-white" />
                        <p className="text-xs text-purple-300">{t("Acesta este textul dezvăluit după rezolvarea celor 5 jocuri în săptămâna evenimentului.")}</p>
                        <label htmlFor={`clue-en-${ed.id}`} className="block text-sm text-amber-300 font-semibold">{t("Indiciu în engleză")}</label>
                        <textarea id={`clue-en-${ed.id}`} rows={3} maxLength={2000} value={editingClue[`${ed.id}:en`] ?? ed.secretClueEn ?? ""} placeholder={t("Opțional. Dacă lipsește, se afișează indiciul în română.")}
                          onChange={event => setEditingClue(values => ({ ...values, [`${ed.id}:en`]: event.target.value }))}
                          className="w-full rounded-lg bg-purple-950/60 border border-purple-700/50 p-3 text-white" />
                        {(editingClue[ed.id] !== undefined || editingClue[`${ed.id}:en`] !== undefined) && <button disabled={savingClueId === ed.id} onClick={() => saveClue(ed.id)} className="rounded-lg px-3 py-2 bg-amber-400 text-purple-950 font-semibold disabled:opacity-50">{savingClueId === ed.id ? t("Se salvează…") : t("Salvează indiciul")}</button>}
                      </div>
                      {ed.cancelled ? <p className="text-red-300">Ediție anulată</p> : new Date(ed.eventDate)>new Date() && <button className="text-sm text-red-300 underline" onClick={async()=>{
                        if(!window.confirm("Anulezi ediția din "+ed.formattedDate+"? Toate echipele înscrise vor fi informate. Acțiunea este definitivă.")) return;
                        try {await api("POST","/api/admin/editions/"+ed.id+"/cancel",{confirm:ed.id}); await loadEditions();}
                        catch {showToast("Ediția nu a putut fi anulată.",false);}
                      }}>Anulează ediția</button>}
                      <AdminCapacity key={JSON.stringify([ed.capacity, season?.capacityRules])} edition={ed} seasonRules={season?.capacityRules}
                        onSave={value => saveCapacity(`editions/${ed.id}`, value)} />
                      <p className="text-xs text-purple-300">{t("Locurile eliberate revin automat echipelor în ordinea înscrierii. Dacă nu mai sunt locuri, acceptarea unei echipe mărește capacitatea.")}</p>
                      {/* Registrations table */}
                      {ed.registrations.length === 0 ? (
                        <p className="text-purple-400/50 text-sm">{t("Nicio echipă înregistrată.")}</p>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-purple-800/30">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-purple-950/50 text-purple-300/60 text-xs uppercase tracking-wide">
                                <th className="px-3 py-2 text-left">{t("Echipă")}</th>
                                <th className="px-3 py-2 text-left">{t("Căpitan")}</th>
                                <th className="px-3 py-2 text-left">Email</th>
                                <th className="px-3 py-2 text-center">{t("Membri")}</th>
                                <th className="px-3 py-2 text-left">Status</th>
                                <th className="px-3 py-2 text-right">{t("Acțiuni")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...ed.registrations].sort((a, b) => Number(b.status === "WAITLISTED") - Number(a.status === "WAITLISTED") || a.registeredAt.localeCompare(b.registeredAt)).map((reg, i) => (
                                <tr key={reg.id} className={`border-t border-purple-800/20 ${i % 2 === 0 ? "" : "bg-purple-950/10"}`}>
                                  <td className="px-3 py-2 font-medium text-white">{reg.teamName}</td>
                                  <td className="px-3 py-2 text-purple-200/80">{reg.captainName}</td>
                                  <td className="px-3 py-2 text-purple-300/60 text-xs">{reg.email}</td>
                                  <td className="px-3 py-2 text-center text-purple-200/80">{reg.memberCount}</td>
                                  <td className={`px-3 py-2 text-xs ${reg.status === "WAITLISTED" ? "text-amber-300" : "text-emerald-300"}`}>{t(reservationLabels[reg.status])}<br /><time>{new Date(reg.registeredAt).toLocaleString(locale(), { timeZone: "Europe/Bucharest" })}</time></td>
                                  <td className="px-3 py-2 text-right">
                                    <div className="flex items-center justify-end gap-2">
                                      {!ed.cancelled && reg.status === "WAITLISTED" && <button disabled={approvingId !== null} onClick={() => approveRegistration(reg.id)} className="rounded-lg px-3 py-2 bg-emerald-700 text-white text-xs disabled:opacity-50">{approvingId === reg.id ? t("Se acceptă…") : t("Acceptă echipa")}</button>}
                                      <button
                                        onClick={() => { setEditingReg(reg); setRegDraft({ teamName: reg.teamName, captainName: reg.captainName, email: reg.email, phoneNumber: reg.phoneNumber ?? "", memberCount: reg.memberCount }); }}
                                        className="p-1 text-purple-400 hover:text-amber-400 transition-colors"
                                        aria-label={t("Editează")} title={t("Editează")}
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        onClick={() => deleteReg(reg.id)}
                                        className="p-1 text-purple-400 hover:text-red-400 transition-colors"
                                        aria-label={t("Șterge")} title={t("Șterge")}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {/* ── TEAMS TAB ── */}
        {activeTab === "teams" && (
          <>
            {loading && <p className="text-purple-400/60 text-sm text-center py-8">{t("Se încarcă echipele...")}</p>}
            {teams.map(team => (
              <div key={team.id} className="rounded-xl border border-purple-800/40 bg-purple-950/20 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-white">{team.name}</span>
                      <span className="text-[10px] font-mono text-amber-400/70 bg-amber-400/10 px-2 py-0.5 rounded">{team.inviteCode}</span>

                    </div>
                    {team.tagline && <p className="text-xs text-purple-300/50 mt-0.5 italic">"{team.tagline}"</p>}
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      onClick={() => { setEditingTeam(team); setTeamDraft({ name: team.name, tagline: team.tagline ?? "" }); }}
                      className="p-1.5 text-purple-400 hover:text-amber-400 transition-colors"
                      aria-label={t("Editează echipă")} title={t("Editează echipă")}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteTeam(team.id)}
                      className="p-1.5 text-purple-400 hover:text-red-400 transition-colors"
                      aria-label={t("Șterge echipă")} title={t("Șterge echipă")}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2">{userRows(team.id)}</div>
              </div>
            ))}
            <h2 className="pt-4 text-xl font-heading text-amber-300">{t("Fără echipă")}</h2>
            {userRows(null)}
            {!loading && teams.length === 0 && (
              <p className="text-purple-400/50 text-sm text-center py-8">{t("Nicio echipă înregistrată.")}</p>
            )}
          </>
        )}

        {activeTab === "games" && (
          <div className="rounded-xl border border-purple-800/40 bg-purple-950/20 p-3 sm:p-6">
            <AdminGames api={api} selection={previewWeek} onWeekChange={setPreviewWeek} openEdition={ed => {
              setSelected(ed.seasonNumber);
              setExpandedEdition(ed.id);
              setJumpTo(ed.id);
              setView("regular");
              setActiveTab("editions");
            }} />
          </div>
        )}

      </div>

      {/* ── Edit Registration Modal ── */}
      {editingReg && (
        <Dialog open onOpenChange={open => { if (!open && !savingEdit) setEditingReg(null); }}>
          <DialogContent aria-describedby={undefined} className="bg-[#0f041e] border border-purple-700/50 rounded-2xl p-6 max-w-md max-h-[90dvh] overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <DialogTitle className="font-bold text-white">{t("Editează Înregistrare")}</DialogTitle>
            </div>
            {[
              { key: "teamName", label: t("Nume echipă") },
              { key: "captainName", label: t("Căpitan") },
              { key: "email", label: "Email" },
              { key: "phoneNumber", label: t("Telefon") },
            ].map(({ key, label }) => (
              <div key={key}>
                <label htmlFor={`admin-reg-${key}`} className="text-xs text-purple-300/70 block mb-1">{label}</label>
                <input
                  id={`admin-reg-${key}`}
                  disabled={savingEdit}
                  value={(regDraft as any)[key] ?? ""}
                  onChange={e => setRegDraft(d => ({ ...d, [key]: e.target.value }))}
                  className="w-full bg-purple-950/60 border border-purple-700/50 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/60"
                />
              </div>
            ))}
            <div>
              <label htmlFor="admin-registration-size" className="text-xs text-purple-300/70 block mb-1">{t("Nr. membri")}</label>
              <input
                id="admin-registration-size" disabled={savingEdit} type="number" min={1} max={6}
                value={regDraft.memberCount ?? 1}
                onChange={e => setRegDraft(d => ({ ...d, memberCount: parseInt(e.target.value) }))}
                className="w-24 bg-purple-950/60 border border-purple-700/50 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/60 text-center"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button disabled={savingEdit} onClick={saveReg} className="flex-1 bg-amber-400 hover:bg-amber-300 text-purple-950 font-bold rounded-lg py-2 text-sm transition-colors flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />  {t("Salvează")} </button>
              <button disabled={savingEdit} onClick={() => setEditingReg(null)} className="px-4 text-purple-300 hover:text-white border border-purple-700/50 rounded-lg text-sm transition-colors">
                 {t("Anulează")} </button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ── Edit Team Modal ── */}
      {editingTeam && (
        <Dialog open onOpenChange={open => { if (!open && !savingEdit) setEditingTeam(null); }}>
          <DialogContent aria-describedby={undefined} className="bg-[#0f041e] border border-purple-700/50 rounded-2xl p-6 max-w-md max-h-[90dvh] overflow-y-auto shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <DialogTitle className="font-bold text-white">{t("Editează Echipă")}</DialogTitle>
            </div>
            {[
              { key: "name", label: t("Nume echipă") },
              { key: "tagline", label: t("Slogan") },
            ].map(({ key, label }) => (
              <div key={key}>
                <label htmlFor={`admin-team-${key}`} className="text-xs text-purple-300/70 block mb-1">{label}</label>
                <input
                  id={`admin-team-${key}`}
                  disabled={savingEdit}
                  value={(teamDraft as any)[key] ?? ""}
                  onChange={e => setTeamDraft(d => ({ ...d, [key]: e.target.value }))}
                  className="w-full bg-purple-950/60 border border-purple-700/50 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-amber-400/60"
                />
              </div>
            ))}
            <p className="text-xs text-purple-300/80">{t("Punctajele sunt administrate din fila Clasament.")}</p>
            <div className="flex gap-2 pt-2">
              <button disabled={savingEdit} onClick={saveTeam} className="flex-1 bg-amber-400 hover:bg-amber-300 text-purple-950 font-bold rounded-lg py-2 text-sm transition-colors flex items-center justify-center gap-1.5">
                <Save className="w-3.5 h-3.5" />  {t("Salvează")} </button>
              <button disabled={savingEdit} onClick={() => setEditingTeam(null)} className="px-4 text-purple-300 hover:text-white border border-purple-700/50 rounded-lg text-sm transition-colors">
                 {t("Anulează")} </button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Confirm Dialog */}
      <AlertDialog open={confirmDialog.isOpen} onOpenChange={(open) => !open && setConfirmDialog(d => ({ ...d, isOpen: false }))}>
        <AlertDialogContent className="bg-purple-950 border-purple-800 text-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-amber-400">{confirmDialog.title}</AlertDialogTitle>
            <AlertDialogDescription className="text-purple-200/80">
              {confirmDialog.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-purple-900 hover:bg-purple-800 border-none text-white">{t("Anulează")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmDialog.action) confirmDialog.action();
                setConfirmDialog(d => ({ ...d, isOpen: false }));
              }}
              className="bg-red-500 hover:bg-red-600 text-white"
            >{t("Confirmă")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
