'use client';

import { CalendarPlus, History, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { useCurrentUser } from '@/features/auth/current-user';
import { CreateMeetingDialog, type StartMode } from './CreateMeetingDialog';
import { JoinByCodeForm } from './JoinByCodeForm';
import { UpcomingMeetings } from './UpcomingMeetings';

/** The main page: join with a code, see what is coming up, and start or schedule one. */
export function MeetingsHome() {
  const user = useCurrentUser();
  // The API allows only hosts and organization admins to create. Others just see the list and join.
  const canCreate = user?.role === 'host' || user?.role === 'org_admin';
  const [dialog, setDialog] = useState<{ open: boolean; mode: StartMode }>({
    open: false,
    mode: 'now',
  });
  const opener = useRef<HTMLElement | null>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const start = (mode: StartMode) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDialog({ open: true, mode });
  };
  // The empty-state button disappears once the list has a meeting, so fall back to "Start now".
  const returnFocusTo = () => (opener.current?.isConnected ? opener.current : startButton.current);

  return (
    <div className="max-w-3xl space-y-8">
      <section className="glass rounded-card p-6">
        <JoinByCodeForm />
      </section>

      <section aria-labelledby="upcoming-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="upcoming-heading" className="text-[22px] leading-7 font-bold text-purple-800">
            Upcoming consultations
          </h2>
          {canCreate && (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                ref={startButton}
                onClick={() => start('now')}
                className={primaryButton}
              >
                <Plus className="size-5" aria-hidden="true" />
                Start now
              </button>
              <button type="button" onClick={() => start('later')} className={secondaryButton}>
                <CalendarPlus className="size-5" aria-hidden="true" />
                Schedule
              </button>
            </div>
          )}
        </div>
        <UpcomingMeetings canCreate={canCreate} onStart={() => start('now')} />
      </section>

      <section aria-label="Past consultations">
        <Link href="/history" className={secondaryButton}>
          <History className="size-5" aria-hidden="true" />
          Past consultations
        </Link>
      </section>

      {canCreate && (
        <CreateMeetingDialog
          open={dialog.open}
          initialMode={dialog.mode}
          returnFocusTo={returnFocusTo}
          onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        />
      )}
    </div>
  );
}
