import { useQuery } from "@tanstack/react-query";
import { CircleDollarSign } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getQueryFn } from "@/lib/queryClient";
import { t as tx } from "@/i18n";

type Group = Record<string, { calls: number; usd: number; unpriced: number }>;
type Usage = {
  limits: { perTester: number; perProject: number; total: number };
  today: { usd: number; calls: number; byUser: Group; byProject: Group };
  last30Days: { usd: number; calls: number; byKind: Group; byModel: Group; byUser: Group };
  userNames: Record<string, string>;
};

const money = (n: number) => `$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`;
const KIND: Record<string, () => string> = {
  draft: () => tx("Drafts"),
  shorten: () => tx("Shorter versions"),
  transcribe: () => tx("Transcriptions"),
};

function Rows({ group, label }: { group: Group; label: (key: string) => string }) {
  const entries = Object.entries(group).sort((a, b) => b[1].usd - a[1].usd);
  if (!entries.length) return <p className="text-sm text-gray-500">{tx("Nothing yet.")}</p>;
  return (
    <ul className="divide-y text-sm">
      {entries.map(([key, g]) => (
        <li key={key} className="py-1.5 flex justify-between gap-3">
          <span>{label(key)}</span>
          <span className="tabular-nums text-gray-700">
            {money(g.usd)} · {tx("{{count}} calls", { count: g.calls })}
            {g.unpriced > 0 && <span className="text-amber-700"> · {tx("{{count}} without a price", { count: g.unpriced })}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The owner's view of the AI spending ledger: estimates from the app's price list, not the providers' bills. */
export function AiSpending() {
  const usage = useQuery<Usage>({ queryKey: ["/api/ai-usage"], queryFn: getQueryFn({ on401: "throw" }) });
  const person = (id: string) => (id === "none" ? tx("Account no longer exists") : usage.data?.userNames[id] ?? `#${id}`);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <CircleDollarSign className="h-5 w-5" aria-hidden="true" /> {tx("AI spending")}
        </CardTitle>
        <p className="text-sm text-gray-600">
          {tx("Estimates from the app's price list, so they can differ a little from the providers' bills. Days run on UTC time.")}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {usage.isLoading ? (
          <p className="text-sm text-gray-500" aria-busy="true">{tx("Loading…")}</p>
        ) : usage.isError || !usage.data ? (
          <p role="alert" className="text-sm text-red-600">{(usage.error as Error)?.message}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-gray-600">{tx("Today")}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {money(usage.data.today.usd)} <span className="text-sm font-normal text-gray-500">/ {money(usage.data.limits.total)}</span>
                </dd>
              </div>
              <div>
                <dt className="text-gray-600">{tx("Last 30 days")}</dt>
                <dd className="text-xl font-semibold tabular-nums">{money(usage.data.last30Days.usd)}</dd>
              </div>
            </dl>
            <p className="text-xs text-gray-500">
              {tx("Daily limits: {{total}} for the whole app, {{tester}} per tester, {{project}} per project (testers only).", {
                total: money(usage.data.limits.total), tester: money(usage.data.limits.perTester), project: money(usage.data.limits.perProject),
              })}
            </p>
            <section>
              <h3 className="font-medium text-sm mb-1">{tx("By person, last 30 days")}</h3>
              <Rows group={usage.data.last30Days.byUser} label={person} />
            </section>
            <section>
              <h3 className="font-medium text-sm mb-1">{tx("By kind of work, last 30 days")}</h3>
              <Rows group={usage.data.last30Days.byKind} label={(k) => KIND[k]?.() ?? k} />
            </section>
            <section>
              <h3 className="font-medium text-sm mb-1">{tx("By model, last 30 days")}</h3>
              <Rows group={usage.data.last30Days.byModel} label={(k) => k} />
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
