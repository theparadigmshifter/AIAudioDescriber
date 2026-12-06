/**
 * Files kept with a project that NarrateCue doesn't read (yet): screenplays,
 * notes, PDFs... (owner, Dec 6, 2026: "keep them as attachments").
 * Downloads go through the app, which answers a short-lived private link.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Paperclip, Trash2 } from "lucide-react";
import { t as tx } from "@/i18n";
import { useToast } from "@/hooks/use-toast";
import { friendlyError } from "@shared/friendly-error";

export interface AttachmentInfo { id: string; name: string; size: number; addedAt?: string }

const sizeText = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function ProjectAttachments({ fileId, attachments }: { fileId: number; attachments?: AttachmentInfo[] }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const r = await fetch(`/api/files/${fileId}/attachments/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || String(r.status));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/files"] }),
    onError: (e) => toast({ title: tx("Could not remove the attachment"), description: friendlyError(e), variant: "destructive" }),
  });
  if (!attachments?.length) return null;
  return (
    <div className="text-xs text-gray-700">
      <p className="flex items-center gap-1 font-medium">
        <Paperclip className="h-3 w-3" aria-hidden="true" />
        {attachments.length === 1 ? tx("1 attachment") : tx("{{n}} attachments", { n: attachments.length })}
      </p>
      <ul className="mt-1 space-y-1">
        {attachments.map((a) => (
          <li key={a.id} className="flex items-center gap-2">
            <a className="truncate underline" href={`/api/files/${fileId}/attachments/${encodeURIComponent(a.id)}`} download={a.name}>
              {a.name}
            </a>
            <span className="shrink-0 text-gray-500">{sizeText(a.size)}</span>
            <button
              type="button"
              className="ml-auto shrink-0 rounded p-1 text-gray-500 hover:text-red-700"
              onClick={() => { if (window.confirm(tx("Remove {{name}} from this project?", { name: a.name }))) remove.mutate(a.id); }}
              disabled={remove.isPending}
              aria-label={tx("Remove {{name}}", { name: a.name })}
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
