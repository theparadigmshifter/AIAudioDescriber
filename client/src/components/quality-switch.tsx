/**
 * Fast / Best: which AI model drafts this project's descriptions, picked
 * right beside Auto (owner, Dec 6, 2026). The same setting as "Best quality"
 * in the editor's Settings menu; changing it here updates both, and the Auto
 * window's cost estimate.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { t as tx } from "@/i18n";

type Tier = "fast" | "best";

export function QualitySwitch({ fileId, disabled = false }: { fileId: number; disabled?: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const file = useQuery<{ aiTier?: string }>({ queryKey: [`/api/files/${fileId}`] });
  const [saving, setSaving] = useState(false);
  const tier: Tier = file.data?.aiTier === "best" ? "best" : "fast";

  const pick = async (next: Tier) => {
    if (next === tier || saving) return;
    setSaving(true);
    try {
      await apiRequest("PUT", `/api/files/${fileId}/ai-tier`, { aiTier: next });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}`] }),
        queryClient.invalidateQueries({ queryKey: [`/api/files/${fileId}/auto/estimate`] }),
      ]);
    } catch {
      toast({ title: tx("Could not change the setting"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const options: Array<{ value: Tier; label: string; hint: string }> = [
    { value: "fast", label: tx("Fast"), hint: tx("Fast: quick, low-cost drafts (about 10 cents per programme hour).") },
    { value: "best", label: tx("Best"), hint: tx("Best: richer drafts that read the picture better (about $3 per programme hour).") },
  ];

  return (
    <div
      role="radiogroup"
      aria-label={tx("AI quality for drafts")}
      className="inline-flex shrink-0 rounded-md border border-purple-200 bg-white p-0.5 text-xs dark:bg-gray-900"
    >
      {options.map((o) => {
        const on = tier === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.hint}
            disabled={disabled || saving || !file.data}
            onClick={() => pick(o.value)}
            className={`rounded px-2.5 py-1 font-medium transition-colors disabled:opacity-60 ${
              on ? "bg-purple-600 text-white" : "text-purple-800 hover:bg-purple-50 dark:text-purple-200 dark:hover:bg-gray-800"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
