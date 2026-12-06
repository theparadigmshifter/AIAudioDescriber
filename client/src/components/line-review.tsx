/**
 * Review tools for one description line, like a translation tool: its status
 * (Draft → Needs review → Approved → Locked) and comments.
 * Locking keeps one take: the take the final render will use.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { friendlyError } from "@shared/friendly-error";
import { LINE_STATUS_LABEL, SETTABLE_STATUSES, type LineStatus } from "@shared/line-review";
import { CheckCircle2, ChevronDown, Circle, CircleDot, Lock, LockOpen, MessageSquare, Mic } from "lucide-react";

import { t as tx, formatLocale } from "@/i18n";
const STYLE: Record<LineStatus, { cls: string; Icon: typeof Circle }> = {
  draft: { cls: "bg-gray-100 text-gray-700", Icon: Circle },
  needs_review: { cls: "bg-amber-100 text-amber-900", Icon: CircleDot },
  approved: { cls: "bg-green-100 text-green-800", Icon: CheckCircle2 },
  locked: { cls: "bg-brand-night text-white", Icon: Lock },
};

/** Send a review action; refresh the script. Returns false (after a toast) on failure. */
export function useLineReview(fileId: number) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return async (segmentId: number | string, action: "status" | "lock" | "unlock", body: object = {}, success?: string) => {
    try {
      await apiRequest("POST", `/api/script/${fileId}/segments/${segmentId}/${action}`, body);
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] });
      if (success) toast({ title: success });
      return true;
    } catch (e) {
      toast({ title: action === "lock" ? tx("Could not lock this line") : tx("Could not change the status"), description: friendlyError(e), variant: "destructive" });
      return false;
    }
  };
}

export function LineStatusMenu({ fileId, segmentId, status, lockedTakeNumber, hasText }: {
  fileId: number; segmentId: number | string; status: LineStatus; lockedTakeNumber?: number | null; hasText: boolean;
}) {
  const act = useLineReview(fileId);
  const { cls, Icon } = STYLE[status];
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium ${cls} focus-visible:outline focus-visible:outline-2`}
          aria-label={tx("Review status: {{v0}}. Change it", { v0: tx(LINE_STATUS_LABEL[status]) })}
        >
          <Icon className="h-3 w-3" aria-hidden="true" />
          {tx(LINE_STATUS_LABEL[status])}{status === "locked" && lockedTakeNumber ? tx(" · take #{{lockedTakeNumber}}", { lockedTakeNumber }) : ""}
          <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {status === "locked" ? (
          <>
            <DropdownMenuLabel className="max-w-[16rem] text-xs font-normal text-gray-600">
              {tx("Locked: the final render uses this take. Unlock to change the words or voice.")}
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => act(segmentId, "unlock", {}, "Unlocked: the line is back in Needs review")}>
              <LockOpen className="mr-2 h-4 w-4" aria-hidden="true" /> {tx("Unlock to edit")}
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel className="text-xs font-normal text-gray-600">{tx("Set the review status")}</DropdownMenuLabel>
            {SETTABLE_STATUSES.map((s) => {
              const { Icon: I } = STYLE[s];
              return (
                <DropdownMenuItem key={s} disabled={s === status || (s === "approved" && !hasText)} onSelect={() => act(segmentId, "status", { status: s })}>
                  <I className="mr-2 h-4 w-4" aria-hidden="true" /> {tx(LINE_STATUS_LABEL[s])}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!hasText} onSelect={() => act(segmentId, "lock", {}, "Locked with the newest take of these words")}>
              <Lock className="mr-2 h-4 w-4" aria-hidden="true" /> {tx("Lock with the newest take")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One click from Draft or Needs review to Approved (owner, Dec 6, 2026). Hidden once approved or locked. */
export function ApproveButton({ fileId, segmentId, status, hasText, onApproved }: {
  fileId: number; segmentId: number | string; status: LineStatus; hasText: boolean;
  /** After approving: the editor moves on to the next line to review. */
  onApproved?: () => void;
}) {
  const act = useLineReview(fileId);
  const [busy, setBusy] = useState(false);
  if (!hasText || status === "approved" || status === "locked") return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        const ok = await act(segmentId, "status", { status: "approved" });
        setBusy(false);
        if (ok) onApproved?.();
      }}
      className="inline-flex h-7 items-center gap-1 rounded-full border border-green-300 bg-white px-2.5 text-xs font-medium text-green-800 hover:bg-green-50 disabled:opacity-60 focus-visible:outline focus-visible:outline-2"
      title={tx("Approve this line")}
    >
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {tx("Approve")}
    </button>
  );
}

/**
 * Which voice-over take Play uses: "Take 2 of 3". "Not voiced yet" when these
 * words have no take (Play makes one). Opens the line's takes.
 */
export function TakeBadge({ current, count, hasText, onOpen }: {
  current: number | null; count: number; hasText: boolean; onOpen: () => void;
}) {
  if (!hasText) return null;
  const label = current
    ? (count > 1 ? tx("Take {{n}} of {{count}}", { n: current, count }) : tx("Take {{n}}", { n: current }))
    : tx("Not voiced yet");
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(); }}
      className={`inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium focus-visible:outline focus-visible:outline-2 ${
        current ? "bg-blue-50 text-blue-900" : "bg-gray-100 text-gray-600"
      }`}
      title={current ? tx("Play uses this take. Open the takes") : tx("Play makes the first take of these words")}
    >
      <Mic className="h-3 w-3" aria-hidden="true" /> {label}
    </button>
  );
}

interface Comment { id: number; body: string; author: string; resolved: boolean; createdAt: string }

export function CommentsButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick} className={`h-7 px-2 text-xs ${count ? "text-blue-800" : "text-gray-500"}`}
      aria-label={count ? (count > 1 ? tx("{{count}} open comments", { count }) : tx("1 open comment")) : tx("Comments")} title={tx("Review comments on this line")}>
      <MessageSquare className="h-3 w-3 mr-1" aria-hidden="true" /> {count || ""}
    </Button>
  );
}

export function CommentsDialog({ fileId, segmentId, line, onClose }: {
  fileId: number; segmentId: number | string | null; line?: string; onClose: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const key = [`/api/script/${fileId}/segments/${segmentId}/comments`];
  const { data } = useQuery<{ comments: Comment[] }>({ queryKey: key, enabled: segmentId !== null });
  const [draft, setDraft] = useState("");
  const send = async (url: string, body: object) => {
    try {
      const res = await apiRequest("POST", url, body);
      queryClient.setQueryData(key, await res.json());
      queryClient.invalidateQueries({ queryKey: [`/api/script/${fileId}`] }); // open-comment counts
      return true;
    } catch (e) {
      toast({ title: tx("Could not save the comment"), description: friendlyError(e), variant: "destructive" });
      return false;
    }
  };
  const comments = data?.comments ?? [];
  return (
    <Dialog open={segmentId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Comments")}</DialogTitle>
          <DialogDescription>{tx("Notes for whoever reviews this line. Comments never change the description.")}</DialogDescription>
        </DialogHeader>
        {line !== undefined && <p className="rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-900">{line || <i className="text-gray-500">{tx("(empty)")}</i>}</p>}
        {comments.length === 0 ? (
          <p className="text-sm text-gray-600">{tx("No comments yet.")}</p>
        ) : (
          <ul className="max-h-64 space-y-2 overflow-auto text-sm">
            {comments.map((c) => (
              <li key={c.id} className={`rounded-md border px-3 py-2 ${c.resolved ? "bg-gray-50 text-gray-500" : ""}`}>
                <div className="flex items-center justify-between gap-2 text-xs text-gray-600">
                  <span><b className="text-gray-800">{c.author}</b> · {new Date(c.createdAt).toLocaleString(formatLocale())}</span>
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-xs"
                    onClick={() => send(`/api/script/${fileId}/comments/${c.id}/resolve`, { resolved: !c.resolved })}>
                    {c.resolved ? tx("Reopen") : tx("Resolve")}
                  </Button>
                </div>
                <p className={`mt-1 whitespace-pre-wrap ${c.resolved ? "line-through" : ""}`}>{c.body}</p>
              </li>
            ))}
          </ul>
        )}
        <form className="space-y-2" onSubmit={async (e) => {
          e.preventDefault();
          if (draft.trim() && await send(`/api/script/${fileId}/segments/${segmentId}/comments`, { body: draft })) setDraft("");
        }}>
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={2000} placeholder={tx("Add a comment…")} aria-label={tx("New comment")} />
          <div className="flex justify-end"><Button type="submit" size="sm" disabled={!draft.trim()}>{tx("Add comment")}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
