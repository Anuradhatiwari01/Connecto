'use client';

import { EllipsisVertical, MicOff, UserX, VideoOff } from 'lucide-react';
import { useRef, useState } from 'react';

import { dangerButton, secondaryButton } from '@/components/ui/button-styles';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { HostAction } from './use-host-controls';

/**
 * What a host can do to one person: mute them, ask them to turn their camera off, or remove them.
 * Removing cannot be undone from here, so it asks first.
 */
export function ParticipantMenu({
  name,
  disabled,
  onAct,
}: {
  name: string;
  /** An action is being sent. */
  disabled: boolean;
  onAct: (action: HostAction) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Set when the menu closes only to open the dialog, so focus is not pulled back behind it.
  const openingDialog = useRef(false);

  return (
    <>
      {/* Not modal: a modal menu hides the rest of the call from assistive tech, and axe flags it. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            disabled={disabled}
            aria-label={`Actions for ${name}`}
            className="grid size-11 shrink-0 place-items-center rounded-full text-purple-800 hover:bg-purple-100 disabled:opacity-50"
          >
            <EllipsisVertical className="size-5" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (!openingDialog.current) return;
            openingDialog.current = false;
            event.preventDefault();
          }}
        >
          <DropdownMenuItem onSelect={() => onAct('mute')}>
            <MicOff className="size-5" aria-hidden="true" />
            Mute
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onAct('request-camera-off')}>
            <VideoOff className="size-5" aria-hidden="true" />
            Ask to turn camera off
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-danger"
            onSelect={() => {
              openingDialog.current = true;
              setConfirming(true);
            }}
          >
            <UserX className="size-5" aria-hidden="true" />
            Remove from call
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <DialogTitle className="text-[22px] leading-7 font-bold text-purple-800">
            Remove {name}?
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-ink">
            They will be disconnected now and will not be able to rejoin this consultation.
          </DialogDescription>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                onAct('remove');
              }}
              className={dangerButton}
            >
              Remove
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
