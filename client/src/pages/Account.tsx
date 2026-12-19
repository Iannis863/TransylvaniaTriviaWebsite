import { t } from "@/lib/i18n";
import TeamRegistrationStatus from "@/components/TeamRegistrationStatus";
import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LogOut, Trash2, UserMinus, ArrowLeft } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export default function Account() {
  const { user, team, refreshAuth, logout, isLoading } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  useEffect(() => {
    if (!isLoading && !user) setLocation("/");
  }, [isLoading, user, setLocation]);
  useEffect(() => {
    if (user) {
      setName(user.name); setEmail(user.email); setPhoneNumber(user.phoneNumber || "");
    }
  }, [user?.id]);
  if (isLoading) return <p role="status" className="p-8 text-purple-200">{t("Se încarcă…")}</p>;
  if (!user) return null;

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name, email, phoneNumber }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setName(data.name); setEmail(data.email); setPhoneNumber(data.phoneNumber || "");
      toast({ title: t("Cont actualizat cu succes!") });
      await refreshAuth();
    } catch (err: any) {
      toast({ title: t("Eroare"), description: t(err.message), variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLeaveTeam = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/teams/leave", {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast({ title: t("Ai părăsit echipa.") });
      await refreshAuth();
    } catch (err: any) {
      toast({ title: t("Eroare"), description: t(err.message), variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast({ title: t("Cont șters definitiv.") });
      // Deletion already destroys the server session.
      await refreshAuth();
    } catch (err: any) {
      toast({ title: t("Eroare"), description: t(err.message), variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 text-white font-sans selection:bg-amber-500/30">
      <main className="max-w-2xl mx-auto px-4 py-16">
        <button
          onClick={() => setLocation("/")}
          className="flex items-center gap-2 text-purple-400 hover:text-amber-400 transition-colors text-sm font-medium mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
           {t("Înapoi la Eveniment")} </button>
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-8">
           {t("Contul Meu")} </h1>

        <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-6 md:p-8 space-y-8">
          <form onSubmit={handleUpdate} className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">{t("Nume")}</Label>
                <Input
                  id="name"
                  autoComplete="nickname"
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="bg-gray-950 border-gray-800 focus:border-amber-500"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">{t("Adresă de email")}</Label>
                <Input
                  id="email"
                  autoComplete="email"
                  maxLength={254}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-gray-950 border-gray-800 focus:border-amber-500"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">{t("Număr de telefon (Opțional)")}</Label>
                <Input
                  id="phone"
                  autoComplete="tel"
                  maxLength={30}
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="bg-gray-950 border-gray-800 focus:border-amber-500"
                  placeholder="07xx xxx xxx"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-amber-500 hover:bg-amber-600 text-black font-semibold"
            >
              {isSubmitting ? t("Se salvează...") : t("Salvează Modificările")}
            </Button>
          </form>

          <hr className="border-gray-800" />

          <div className="space-y-4">
            <h3 className="text-xl font-semibold">{t("Echipa Ta")}</h3>
            <TeamRegistrationStatus />
            {team ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-950 rounded-lg border border-gray-800 gap-4">
                <div className="min-w-0">
                  <p className="break-words font-medium">{team.name}</p>
                  <p className="text-sm text-gray-400">
                     {t("Rol:")} {user.role === "TEAM_LEADER" ? t("Căpitan") : t("Membru")}
                  </p>
                </div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button disabled={isSubmitting} variant="outline" className="border-red-500/50 text-red-400 hover:bg-red-500/10 hover:text-red-400 shrink-0">
                      <UserMinus className="w-4 h-4 mr-2" />
                       {t("Părăsește Echipa")} </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="bg-gray-900 border-gray-800 text-white">
                    <AlertDialogHeader>
                      <AlertDialogTitle>{t("Ești sigur?")}</AlertDialogTitle>
                      <AlertDialogDescription className="text-gray-400">
                        {user.role === "TEAM_LEADER"
                          ? t("Ești căpitanul echipei. Dacă pleci, cel mai vechi membru va deveni noul căpitan. Dacă ești singurul membru, echipa va fi ștearsă definitiv.")
                          : t("Vei părăsi această echipă și nu vei mai avea acces la progresul ei.")}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel className="bg-transparent border-gray-700 hover:bg-gray-800 text-white">{t("Anulează")}</AlertDialogCancel>
                      <AlertDialogAction onClick={handleLeaveTeam} className="bg-red-500 hover:bg-red-600 text-white">
                         {t("Confirmă")} </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ) : (
              <p className="text-gray-400 text-sm">{t("Nu ești în nicio echipă în acest moment.")}</p>
            )}
          </div>

          <hr className="border-gray-800" />

          <div className="space-y-4">
            <h3 className="text-xl font-semibold">{t("Deconectare")}</h3>
            <p className="text-sm text-gray-400">
               {t("Ieși din contul tău de pe acest dispozitiv.")} </p>
            <Button variant="outline" disabled={isSubmitting} onClick={async () => { setIsSubmitting(true); if (await logout()) setLocation("/"); setIsSubmitting(false); }} className="w-full sm:w-auto text-white border-gray-700 hover:bg-gray-800">
              <LogOut className="w-4 h-4 mr-2" />
               {t("Deconectare")} </Button>
          </div>

          <hr className="border-gray-800" />

          <div className="space-y-4">
            <h3 className="text-xl font-semibold text-red-400">{t("Ștergere Cont")}</h3>
            <p className="text-sm text-gray-400">
               {t("Vei părăsi automat echipa, iar contul tău va fi șters definitiv.")} </p>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button disabled={isSubmitting} variant="destructive" className="w-full sm:w-auto">
                  <Trash2 className="w-4 h-4 mr-2" />
                   {t("Șterge Contul")} </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-gray-900 border-gray-800 text-white">
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("Ești sigur?")}</AlertDialogTitle>
                  <AlertDialogDescription className="text-gray-400">
                     {t("Acest lucru îți va șterge permanent contul.")} </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="bg-transparent border-gray-700 hover:bg-gray-800 text-white">{t("Anulează")}</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteAccount} className="bg-red-500 hover:bg-red-600 text-white">
                     {t("Șterge Contul")} </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </main>
    </div>
  );
}
