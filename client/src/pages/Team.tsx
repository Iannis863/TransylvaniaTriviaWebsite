import { useEffect } from "react";
import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { t } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import TeamDashboard from "@/components/TeamDashboard";

export default function Team() {
  const { isLoading } = useAuth();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);
  return <main className="min-h-screen bg-[#07020d] text-white pb-16">
    <div className="mx-auto max-w-5xl px-5 pt-8 flex items-center justify-between gap-4">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-purple-200 hover:text-amber-300">
        <ArrowLeft className="size-4 shrink-0" />{t("Înapoi la pagina principală")}
      </Link>
      <h1 className="font-heading text-amber-300 tracking-wider text-right">{t("Echipa Mea")}</h1>
    </div>
    {isLoading ? <p role="status" className="py-24 text-center">{t("Se încarcă…")}</p> : <TeamDashboard />}
  </main>;
}
