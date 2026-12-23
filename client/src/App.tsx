import { lazy, Suspense, useEffect } from "react";
import { t, useLanguage } from "@/lib/i18n";
import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { AuthProvider } from "@/lib/auth-context";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import PageErrorBoundary from "@/components/PageErrorBoundary";

const Christmas = lazy(() => import("@/pages/Christmas"));
const ChristmasRules = lazy(() => import("@/pages/ChristmasRules"));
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
        <Route path="/pariudecraciun/regulament" component={ChristmasRules} />
        <Route path="/pariudecraciun" component={Christmas} />
        <Route path="/:slug" component={CustomEvent} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  useLocation();
  const language = useLanguage();
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Toaster />
        <PageErrorBoundary><Router /></PageErrorBoundary>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
