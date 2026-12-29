import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Home from "@/pages/home";
import DemoWorkbench from "@/pages/demo";
import EnhancedScriptEditorV2 from "@/pages/enhanced-script-editor-v2";
import NotFound from "@/pages/not-found";
import Testers from "@/pages/testers";
import { AuthGate } from "@/components/auth-gate";
import { UpdateNotice } from "@/components/update-notice";
import { useTranslation } from "react-i18next";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      {/* Test upload functionality moved to main interface */}
      <Route path="/enhanced-script-editor/:fileId" component={EnhancedScriptEditorV2} />
      <Route path="/testers" component={Testers} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  // Re-draw every page when the language changes (texts are translated as they are drawn).
  const { i18n } = useTranslation();
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <UpdateNotice />
        {/* The four-colour brand stripe across the top of every page; it stays on top while the page scrolls (owner's iPhone test, Dec 6, 2026) */}
        <div className="brand-stripe sticky top-0 z-40 h-1.5 w-full" aria-hidden="true" />
        <Switch>
          <Route path="/demo" component={DemoWorkbench} />
          <Route>
            <AuthGate key={i18n.resolvedLanguage}>
              <Router />
            </AuthGate>
          </Route>
        </Switch>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
