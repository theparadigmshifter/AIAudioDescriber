/**
 * "New take": the free voice reads the same words the same way every time,
 * so a new take changes one thing: speed, voice, a pronunciation, or the words
 * (an AI rewrite the writer accepts).
 */
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";

const STEP = 0.05; // matches VOICE.TAKE_SPEED_STEP on the server
const MIN = 0.85, MAX = 1.15;

export function NewTakeMenu({ disabled, last, voices, onTake, onRewrite, onPronunciation, onTakes }: {
  disabled: boolean;
  last?: { baseSpeed: number; voice: string };
  voices: { id: string; label: string }[];
  onTake: (t: { baseSpeed?: number; voice?: string }) => void;
  onRewrite: () => void;
  onPronunciation: () => void;
  onTakes: () => void;
}) {
  const speed = last?.baseSpeed ?? 1;
  const round = (x: number) => Math.round(x * 100) / 100;
  const slower = round(Math.max(MIN, speed - STEP)), faster = round(Math.min(MAX, speed + STEP));
  const label = (x: number) => (Math.abs(x - 1) < 0.005 ? "normal" : `${Math.round(Math.abs(x - 1) * 100)}% ${x > 1 ? "faster" : "slower"}`);
  return (
    // Not modal: a window opened from this menu then gets Esc and focus normally.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" disabled={disabled} className="text-xs px-2 py-1 h-7" title="Make another take: change the speed, voice, a pronunciation or the words">
          New take <ChevronDown className="h-3 w-3 ml-0.5" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs font-normal text-gray-600">
          {last ? `Last take: ${voices.find((v) => v.id === last.voice)?.label ?? last.voice}, ${label(speed)}` : "Change one thing and listen again"}
        </DropdownMenuLabel>
        <DropdownMenuItem disabled={slower === speed} onSelect={() => onTake({ baseSpeed: slower, voice: last?.voice })}>Slower ({label(slower)})</DropdownMenuItem>
        <DropdownMenuItem disabled={faster === speed} onSelect={() => onTake({ baseSpeed: faster, voice: last?.voice })}>Faster ({label(faster)})</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Another voice</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-72 overflow-auto">
            {voices.map((v) => (
              <DropdownMenuItem key={v.id} disabled={v.id === last?.voice} onSelect={() => onTake({ baseSpeed: speed, voice: v.id })}>{v.label}</DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onSelect={onPronunciation}>Fix a pronunciation…</DropdownMenuItem>
        <DropdownMenuItem onSelect={onRewrite}>Rewrite with AI…</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onTakes}>All takes…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
