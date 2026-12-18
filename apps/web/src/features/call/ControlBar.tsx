'use client';

import {
  MessageCircle,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  Users,
  Video,
  VideoOff,
  type LucideIcon,
} from 'lucide-react';
import type { Ref } from 'react';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export type SidePanel = 'participants' | 'chat' | 'notes';

export interface ControlBarProps {
  micOn: boolean;
  cameraOn: boolean;
  sharing: boolean;
  panel: SidePanel | null;
  /** Hosts only: people waiting to be admitted. Shown on the Participants button. */
  waitingCount?: number;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleShare: () => void;
  onTogglePanel: (panel: SidePanel) => void;
  onLeave: () => void;
  leaveRef?: Ref<HTMLButtonElement>;
}

const circle =
  'relative grid size-12 shrink-0 place-items-center rounded-full transition-colors duration-150 disabled:opacity-50';

function IconButton({
  label,
  Icon,
  className,
  pressed,
  badge,
  onClick,
}: {
  label: string;
  Icon: LucideIcon;
  className: string;
  /** For buttons that open or close something. Mic and camera say their state in their label. */
  pressed?: boolean;
  /** A count shown on the corner. It is part of the label, so it is hidden from screen readers. */
  badge?: number;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          onClick={onClick}
          className={cn(circle, className)}
        >
          <Icon className="size-6" aria-hidden="true" />
          {badge ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-bold text-white"
            >
              {badge}
            </span>
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const idle = 'bg-purple-100 text-purple-800 hover:bg-purple-200';
/** Muted and camera off: the slashed icon on a slightly darker fill (DESIGN.md 5.5). */
const off = 'bg-purple-200 text-purple-800 hover:bg-purple-400/60';
const active = 'bg-purple-600 text-white hover:bg-purple-700';

/**
 * The floating pill under the video grid (DESIGN.md 5.5). Recording and "More" come with their own
 * features. It never wraps.
 */
export function ControlBar({
  micOn,
  cameraOn,
  sharing,
  panel,
  waitingCount = 0,
  onToggleMic,
  onToggleCamera,
  onToggleShare,
  onTogglePanel,
  onLeave,
  leaveRef,
}: ControlBarProps) {
  return (
    <TooltipProvider delayDuration={300}>
      <div
        role="toolbar"
        aria-label="Call controls"
        className="glass-strong flex flex-nowrap items-center gap-1.5 rounded-pill p-2 sm:gap-2"
      >
        <IconButton
          label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          Icon={micOn ? Mic : MicOff}
          className={micOn ? idle : off}
          onClick={onToggleMic}
        />
        <IconButton
          label={cameraOn ? 'Turn off camera' : 'Turn on camera'}
          Icon={cameraOn ? Video : VideoOff}
          className={cameraOn ? idle : off}
          onClick={onToggleCamera}
        />
        <IconButton
          label={sharing ? 'Stop sharing your screen' : 'Share your screen'}
          Icon={MonitorUp}
          className={sharing ? active : idle}
          onClick={onToggleShare}
        />
        <IconButton
          label={waitingCount > 0 ? `Participants, ${waitingCount} waiting` : 'Participants'}
          badge={waitingCount}
          Icon={Users}
          pressed={panel === 'participants'}
          className={panel === 'participants' ? active : idle}
          onClick={() => onTogglePanel('participants')}
        />
        <IconButton
          label="Chat"
          Icon={MessageCircle}
          pressed={panel === 'chat'}
          className={panel === 'chat' ? active : idle}
          onClick={() => onTogglePanel('chat')}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              ref={leaveRef}
              type="button"
              aria-label="Leave the call"
              onClick={onLeave}
              className="grid h-[52px] w-[86px] shrink-0 place-items-center rounded-pill bg-danger text-white shadow-[0_8px_18px_color-mix(in_srgb,var(--danger)_35%,transparent)] transition-[filter] duration-150 hover:brightness-110"
            >
              <Phone className="size-6 rotate-[135deg]" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Leave the call</TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
