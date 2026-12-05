import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Home from "@/pages/home";
// Removed test upload page - functionality consolidated
import EnhancedScriptEditor from "@/pages/enhanced-script-editor";
import EnhancedScriptEditorV2 from "@/pages/enhanced-script-editor-v2";
import NotFound from "@/pages/not-found";
import Testers from "@/pages/testers";
import { AuthGate } from "@/components/auth-gate";
import { UpdateNotice } from "@/components/update-notice";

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
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <UpdateNotice />
        {/* The four-colour brand stripe across the top of every page */}
        <div className="brand-stripe h-1.5 w-full" aria-hidden="true" />
        <AuthGate>
          <Router />
        </AuthGate>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
