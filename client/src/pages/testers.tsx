import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, KeyRound, UserMinus, UserPlus, Users } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getQueryFn, ME_KEY, queryClient } from "@/lib/queryClient";

import { t as tx } from "@/i18n";
import { AiSpending } from "@/components/ai-spending";
type Person = { id: number; username: string; isOwner: boolean };
type Me = { username: string; isOwner?: boolean } | null;
/** A password the server just made: shown once, here only. */
type Fresh = { username: string; password: string; kind: "added" | "reset" };

const TESTERS_KEY = ["/api/testers"];

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) queryClient.setQueryData(ME_KEY, null);
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data as T;
}

function PasswordOnce({ fresh, onDone }: { fresh: Fresh; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(fresh.password).catch(() => undefined);
    setCopied(true);
  };
  return (
    <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-4 space-y-3">
      <p className="text-sm text-gray-800">
        {fresh.kind === "added" ? <>{tx("Added")} <strong>{fresh.username}</strong>.</> : <>{tx("New password for")} <strong>{fresh.username}</strong>{tx(". Their old one no longer works, and they've been signed out.")}</>}{" "}
        {tx("Send them this password privately (not in a group chat).")} <strong>{tx("It is shown only now.")}</strong>
      </p>
      <div className="flex items-center gap-2">
        <code className="flex-1 select-all rounded bg-white px-3 py-2 font-mono text-sm border" aria-label={tx("Password")}>{fresh.password}</code>
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          {copied ? <Check className="mr-1 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-1 h-4 w-4" aria-hidden="true" />}
          {copied ? tx("Copied") : tx("Copy")}
        </Button>
      </div>
      <Button type="button" size="sm" variant="secondary" onClick={onDone}>{tx("Done, I've sent it")}</Button>
    </div>
  );
}

function YourPassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const change = useMutation({
    mutationFn: () => call("POST", "/api/auth/password", { currentPassword: current, newPassword: next }),
    onSuccess: () => { setDone(true); setCurrent(""); setNext(""); setAgain(""); },
    onError: (e: Error) => setError(e.message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (next !== again) return setError("The two new passwords don't match.");
    if (next.length < 12) return setError("Use at least 12 characters.");
    change.mutate();
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{tx("Your password")}</CardTitle>
        <p className="text-sm text-gray-600">{tx("At least 12 characters. A short sentence is easy to remember and hard to guess. Your other devices will be signed out.")}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4 max-w-sm">
          {/* Lets password managers save the new password under the right name. */}
          <input type="text" name="username" autoComplete="username" value={me()} readOnly hidden />
          <div className="space-y-1.5">
            <Label htmlFor="current-password">{tx("Current password")}</Label>
            <Input id="current-password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-password">{tx("New password")}</Label>
            <Input id="new-password" type="password" autoComplete="new-password" required minLength={12} value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-password-again">{tx("New password again")}</Label>
            <Input id="new-password-again" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {done && <p role="status" className="text-sm text-green-700">{tx("Password changed. Use the new one next time you sign in.")}</p>}
          <Button type="submit" disabled={change.isPending}>{change.isPending ? tx("Saving…") : tx("Change password")}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

const me = () => queryClient.getQueryData<Me>(ME_KEY)?.username ?? "";

export default function Testers() {
  const { data: me } = useQuery<Me>({ queryKey: ME_KEY, queryFn: getQueryFn({ on401: "returnNull" }) });
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ person: Person; action: "reset" | "remove" } | null>(null);

  const people = useQuery<Person[]>({
    queryKey: TESTERS_KEY,
    queryFn: () => call<Person[]>("GET", "/api/testers"),
    enabled: !!me?.isOwner,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: TESTERS_KEY });

  const add = useMutation({
    mutationFn: (username: string) => call<{ username: string; password: string }>("POST", "/api/testers", { username }),
    onSuccess: (r) => { setFresh({ ...r, kind: "added" }); setName(""); refresh(); },
    onError: (e: Error) => setError(e.message),
  });
  const reset = useMutation({
    mutationFn: (p: Person) => call<{ username: string; password: string }>("POST", `/api/testers/${p.id}/password`),
    onSuccess: (r) => setFresh({ ...r, kind: "reset" }),
    onError: (e: Error) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: (p: Person) => call("DELETE", `/api/testers/${p.id}`),
    onSuccess: () => { setFresh(null); refresh(); },
    onError: (e: Error) => setError(e.message),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFresh(null);
    add.mutate(name.trim());
  };
  const confirmed = () => {
    if (!confirm) return;
    setError(null);
    setFresh(null);
    (confirm.action === "reset" ? reset : remove).mutate(confirm.person);
    setConfirm(null);
  };

  const testers = (people.data ?? []).filter((p) => !p.isOwner);

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-3">
          <Link href="/" className="inline-flex items-center text-sm text-gray-600 hover:text-gray-900">
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" /> {tx("Back")}
          </Link>
          <h1 className="text-xl font-semibold text-gray-900 flex items-center gap-2">
            <Users className="h-5 w-5" aria-hidden="true" /> {tx("Testers & your password")}
          </h1>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {!me?.isOwner ? (
          <Card><CardContent className="pt-6 text-sm text-gray-700">{tx("Only the owner can manage testers.")}</CardContent></Card>
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{tx("Add a tester")}</CardTitle>
                <p className="text-sm text-gray-600">
                  {tx("The app makes a strong password for them. Each tester sees only their own projects; you see everyone's.")}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3 sm:items-end">
                  <div className="flex-1 space-y-1.5">
                    <Label htmlFor="tester-name">{tx("Sign-in name")}</Label>
                    <Input id="tester-name" value={name} onChange={(e) => setName(e.target.value)} required
                      autoComplete="off" spellCheck={false} placeholder={tx("e.g. ana.lopez")} aria-describedby="tester-name-help" />
                    <p id="tester-name-help" className="text-xs text-gray-500">{tx("3–40 letters, digits, dots, dashes or underscores.")}</p>
                  </div>
                  <Button type="submit" disabled={add.isPending || !name.trim()} className="sm:mb-5">
                    <UserPlus className="mr-1 h-4 w-4" aria-hidden="true" /> {add.isPending ? tx("Adding…") : tx("Add tester")}
                  </Button>
                </form>
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                {fresh && <PasswordOnce fresh={fresh} onDone={() => setFresh(null)} />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{tx("People who can sign in")}</CardTitle>
              </CardHeader>
              <CardContent>
                {people.isLoading ? (
                  <p className="text-sm text-gray-500" aria-busy="true">{tx("Loading…")}</p>
                ) : people.isError ? (
                  <p role="alert" className="text-sm text-red-600">{(people.error as Error).message}</p>
                ) : (
                  <ul className="divide-y">
                    {(people.data ?? []).filter((p) => p.isOwner).map((p) => (
                      <li key={p.id} className="py-3 flex items-center justify-between">
                        <span className="font-medium">{p.username}</span>
                        <span className="text-xs text-gray-500">{tx("Owner (you)")}</span>
                      </li>
                    ))}
                    {testers.map((p) => (
                      <li key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{p.username}</span>
                        <span className="flex gap-2">
                          <Button variant="outline" size="sm" onClick={() => setConfirm({ person: p, action: "reset" })}
                            disabled={reset.isPending} aria-label={tx("New password for {{username}}", { username: p.username })}>
                            <KeyRound className="mr-1 h-4 w-4" aria-hidden="true" /> {tx("New password")}
                          </Button>
                          <Button variant="outline" size="sm" className="text-red-700 hover:text-red-800"
                            onClick={() => setConfirm({ person: p, action: "remove" })}
                            disabled={remove.isPending} aria-label={tx("Remove {{username}}", { username: p.username })}>
                            <UserMinus className="mr-1 h-4 w-4" aria-hidden="true" /> {tx("Remove")}
                          </Button>
                        </span>
                      </li>
                    ))}
                    {testers.length === 0 && <li className="py-3 text-sm text-gray-500">{tx("No testers yet. Add one above.")}</li>}
                  </ul>
                )}
              </CardContent>
            </Card>

            <AiSpending />

            <YourPassword />
          </>
        )}
      </div>

      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.action === "reset" ? tx("Give {{username}} a new password?", { username: confirm.person.username }) : tx("Remove {{username}}?", { username: confirm?.person.username })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.action === "reset"
                ? tx("Their current password stops working at once and they're signed out. You'll see the new one once.")
                : tx("They're signed out at once and can't sign in again. Their projects move to you, so no work is lost. You can add them again later.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmed} className={confirm?.action === "remove" ? "bg-red-600 hover:bg-red-700" : undefined}>
              {confirm?.action === "reset" ? tx("Make new password") : tx("Remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
