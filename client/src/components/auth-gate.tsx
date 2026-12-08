import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BRAND } from "@shared/brand";
import { LanguageSwitcher, saveAccountLanguage } from "@/components/language-switcher";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ClipboardList, LogOut, UserRound, Users, X } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getQueryFn, queryClient, ME_KEY } from "@/lib/queryClient";

import i18n, { t as tx } from "@/i18n";
type Me = { username: string; isOwner?: boolean; language?: string | null; pmUrl?: string } | null;

/** Drops every cached answer except "who is signed in", so one user never sees another's data. */
function forgetOtherData() {
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] });
}

function SignIn() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const signIn = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not sign in.");
      return body as NonNullable<Me>;
    },
    onSuccess: (me) => {
      setPassword("");
      forgetOtherData();
      queryClient.setQueryData(ME_KEY, me);
    },
    onError: (e: Error) => setError(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    signIn.mutate();
  };

  return (
    <main className="min-h-screen w-full flex items-center justify-center bg-gray-50 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">{BRAND.NAME}</CardTitle>
          <p className="text-sm text-gray-600">{tx(BRAND.TAGLINE)}</p>
          <p className="text-sm text-gray-600">{tx("Sign in to continue.")}</p>
          <LanguageSwitcher />
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4" aria-describedby={error ? "signin-error" : undefined}>
            <div className="space-y-1.5">
              <Label htmlFor="username">{tx("Name")}</Label>
              <Input id="username" autoComplete="username" autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">{tx("Password")}</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && <p id="signin-error" role="alert" className="text-sm text-red-600">{error}</p>}
            <Button type="submit" className="w-full" disabled={signIn.isPending}>
              {signIn.isPending ? tx("Signing in…") : tx("Sign in")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

function SignOutButton({ username, isOwner, pmUrl }: { username: string; isOwner?: boolean; pmUrl?: string }) {
  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => undefined);
    forgetOtherData();
    queryClient.setQueryData(ME_KEY, null);
  };
  // On a phone the bar folds into one small round button (owner, Dec 6, 2026): open, it
  // covered text and buttons at the bottom of the screen. Wider windows show it as before.
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={boxRef} className="fixed bottom-3 right-3 z-50 flex flex-col items-end gap-2">
      <div id="account-bar" data-testid="account-bar"
        className={`${open ? "flex" : "hidden"} sm:flex flex-wrap items-center justify-end gap-2 rounded-md border bg-white/95 px-2 py-1 text-xs text-gray-600 shadow-sm max-w-[calc(100vw-1.5rem)]`}>
        <LanguageSwitcher className="text-xs" />
        <span>{username}</span>
        {isOwner && (
          <Link href="/testers" className="inline-flex h-7 items-center rounded-md px-2 hover:bg-gray-100">
            <Users className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> {tx("Testers")}
          </Link>
        )}
        {isOwner && pmUrl && (
          <a href={pmUrl} target="_blank" rel="noopener noreferrer" data-testid="pm-link"
            className="inline-flex h-7 items-center rounded-md px-2 hover:bg-gray-100" title={tx("Your planning page (opens in a new tab)")}>
            <ClipboardList className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> {tx("PM")}
          </a>
        )}
        <Button variant="ghost" size="sm" className="h-7 px-2" onClick={signOut}>
          <LogOut className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> {tx("Sign out")}
        </Button>
      </div>
      <button type="button" className="sm:hidden flex h-9 w-9 items-center justify-center rounded-full border bg-white/95 text-gray-700 shadow-sm"
        onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="account-bar"
        aria-label={tx("Account: {{name}}", { name: username })} data-testid="account-toggle">
        {open ? <X className="h-4 w-4" aria-hidden="true" /> : <UserRound className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

function useAccountLanguage(me: Me | undefined) {
  useEffect(() => {
    if (!me) return;
    const here = i18n.resolvedLanguage ?? "en";
    if (me.language && me.language !== here) void i18n.changeLanguage(me.language);
    else if (!me.language) void saveAccountLanguage(here);
  }, [me?.username, me?.language]);
}

/** Shows the sign-in page until there is a session; signs out everywhere on any 401. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useQuery<Me>({ queryKey: ME_KEY, queryFn: getQueryFn({ on401: "returnNull" }) });
  useAccountLanguage(me);
  if (isLoading) return <div className="min-h-screen" aria-busy="true" />;
  if (!me) return <SignIn />;
  return (
    <>
      {children}
      <SignOutButton username={me.username} isOwner={me.isOwner} pmUrl={me.pmUrl} />
    </>
  );
}
