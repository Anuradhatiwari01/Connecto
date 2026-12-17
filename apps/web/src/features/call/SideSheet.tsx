'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { useNarrowScreen } from './use-narrow-screen';

/**
 * The one place chat and the session tools open (DESIGN.md 5.6). On a wide screen it slides over
 * the right of the video area, so the video never changes size and the control bar stays in
 * reach. On a phone it is a full screen. It is not modal: the microphone, camera and leave buttons
 * keep working while it is open. Escape and the close button close it, and focus goes back to
 * whatever opened it.
 *
 * Mount it while a panel is open and leave it out otherwise.
 */
export function SideSheet({
  label,
  onClose,
  children,
}: {
  /** Names the sheet for screen readers. The panel inside keeps its own visible heading. */
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const narrow = useNarrowScreen();
  const opener = useRef<HTMLElement | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const shown = useRef(false);

  // Another panel replaced this one: the control just pressed is now the one to return to.
  useEffect(() => {
    const active = document.activeElement;
    if (shown.current && active instanceof HTMLElement && !sheet.current?.contains(active)) {
      opener.current = active;
    }
    shown.current = true;
  }, [label]);

  const content = (
    <DialogPrimitive.Content
      ref={sheet}
      aria-describedby={undefined}
      // Clicking the video or a control is not a reason to close it.
      onInteractOutside={(event) => event.preventDefault()}
      onOpenAutoFocus={() => {
        opener.current = document.activeElement as HTMLElement | null;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        opener.current?.focus();
      }}
      className={cn(
        'glass-strong z-30 flex flex-col overflow-hidden shadow-card motion-safe:animate-[sheet-in_240ms_cubic-bezier(0.2,0.8,0.2,1)]',
        narrow ? 'fixed inset-0' : 'absolute inset-y-0 right-0 w-[min(410px,100%)] rounded-card',
      )}
    >
      <DialogPrimitive.Close
        aria-label="Close panel"
        className="absolute top-2 right-2 z-10 grid size-11 place-items-center rounded-full text-purple-800 hover:bg-purple-100"
      >
        <X className="size-5" aria-hidden="true" />
      </DialogPrimitive.Close>
      {/* A paragraph, not a heading: the panel inside already has the visible one. */}
      <DialogPrimitive.Title asChild>
        <p className="sr-only">{label}</p>
      </DialogPrimitive.Title>
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-4 overflow-y-auto">{children}</div>
      </div>
    </DialogPrimitive.Content>
  );

  return (
    <DialogPrimitive.Root
      open
      modal={false}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {narrow ? <DialogPrimitive.Portal>{content}</DialogPrimitive.Portal> : content}
    </DialogPrimitive.Root>
  );
}
