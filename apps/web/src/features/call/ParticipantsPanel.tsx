'use client';

import type { Participant } from 'livekit-client';
import { Mic, MicOff } from 'lucide-react';
import type { ReactNode } from 'react';

import { ParticipantMenu } from './ParticipantMenu';
import type { HostAction } from './use-host-controls';
import { useMicMuted } from './use-mic-muted';

/** What a host can do from the panel. Left out for everyone else, who never see the menu. */
export interface HostControls {
  onAct: (identity: string, action: HostAction) => void;
  /** An action is being sent. */
  pending: boolean;
  failed: boolean;
}

function Row({ participant, host }: { participant: Participant; host?: HostControls }) {
  const muted = useMicMuted(participant);
  const name = participant.name || participant.identity;
  const Icon = muted ? MicOff : Mic;
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="truncate font-medium text-purple-800">
        {name}
        {participant.isLocal && ' (You)'}
      </span>
      <span className="flex shrink-0 items-center gap-1 text-sm text-ink">
        <Icon className="size-4" aria-hidden="true" />
        {muted ? 'Microphone off' : 'Microphone on'}
        {host && !participant.isLocal && (
          <ParticipantMenu
            name={name}
            disabled={host.pending}
            onAct={(action) => host.onAct(participant.identity, action)}
          />
        )}
      </span>
    </li>
  );
}

/**
 * Everyone in the call, with their microphone state. A host also sees who is waiting to join, and
 * can mute, ask or remove each person.
 */
export function ParticipantsPanel({
  participants,
  waiting,
  host,
}: {
  participants: readonly Participant[];
  waiting?: ReactNode;
  host?: HostControls;
}) {
  return (
    <div>
      {waiting}
      <h3 className="text-lg font-semibold text-purple-800">
        Participants <span className="font-normal text-ink">({participants.length})</span>
      </h3>
      <ul className="mt-2 divide-y divide-purple-200">
        {participants.map((participant) => (
          <Row key={participant.identity} participant={participant} host={host} />
        ))}
      </ul>
      {host?.failed && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          That did not go through. Try again.
        </p>
      )}
    </div>
  );
}
