'use client';

import type { RefObject } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/**
 * "Leave this consultation?" (DESIGN.md 9). A host can also end it for everyone, which closes the
 * room for all participants, so that button is separate and red.
 */
export function LeaveDialog({
  open,
  onOpenChange,
  canEndForAll,
  ending,
  error,
  onLeave,
  onEndForAll,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canEndForAll: boolean;
  ending: boolean;
  error: string | null;
  onLeave: () => void;
  onEndForAll: () => void;
  /** Radix only returns focus to a DialogTrigger, and this dialog is opened from the control bar. */
  returnFocusTo: RefObject<HTMLElement | null>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
      >
        <DialogTitle className="text-[22px] leading-7 font-bold text-purple-800">
          Leave this consultation?
        </DialogTitle>
        <DialogDescription className="mt-2 text-base text-ink">
          {canEndForAll
            ? 'If you leave, the consultation stays open for everyone else. If you end it, everyone is disconnected.'
            : 'You can rejoin while the consultation is still open.'}
        </DialogDescription>

        {error && (
          <p role="alert" className="mt-4 font-medium text-danger">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => onOpenChange(false)} className={primaryButton}>
            Stay
          </button>
          <button type="button" onClick={onLeave} disabled={ending} className={secondaryButton}>
            Leave
          </button>
          {canEndForAll && (
            <button
              type="button"
              onClick={onEndForAll}
              disabled={ending}
              className={cn(
                'inline-flex min-h-11 items-center justify-center rounded-pill bg-danger px-6 font-semibold text-white transition-[filter] duration-150 hover:brightness-110 disabled:pointer-events-none disabled:opacity-50',
              )}
            >
              {ending ? 'Ending...' : 'End for everyone'}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
