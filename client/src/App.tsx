import { lazy, Suspense } from "react";
import { publicMultilingual, t, useLanguage } from "@/lib/i18n";
import LanguageToggle from "@/components/LanguageToggle";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { AuthProvider } from "@/lib/auth-context";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import PageErrorBoundary from "@/components/PageErrorBoundary";

const AdminPanel = lazy(() => import("@/pages/AdminPanel"));
const Team = lazy(() => import("@/pages/Team"));
const Account = lazy(() => import("@/pages/Account"));
const CustomEvent = lazy(() => import("@/pages/CustomEvent"));

function Router() {
  return (
    <Suspense fallback={<main role="status" className="min-h-screen bg-[#07020d] p-8 text-purple-200">{t("Se încarcă…")}</main>}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/admin" component={AdminPanel} />
        <Route path="/echipa" component={Team} />
        <Route path="/cont" component={Account} />
        <Route path="/:slug" component={CustomEvent} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  useLanguage();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {publicMultilingual ? <LanguageToggle /> : <Route path="/admin" component={LanguageToggle} />}
        <Toaster />
        <PageErrorBoundary><Router /></PageErrorBoundary>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
