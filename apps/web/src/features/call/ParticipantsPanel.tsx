'use client';

import type { Participant } from 'livekit-client';
import { Mic, MicOff } from 'lucide-react';

import { useMicMuted } from './use-mic-muted';

function Row({ participant }: { participant: Participant }) {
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
      </span>
    </li>
  );
}

/** Everyone in the call, with their microphone state. */
export function ParticipantsPanel({ participants }: { participants: readonly Participant[] }) {
  return (
    <div>
      <h3 className="text-lg font-semibold text-purple-800">
        Participants <span className="font-normal text-ink">({participants.length})</span>
      </h3>
      <ul className="mt-2 divide-y divide-purple-200">
        {participants.map((participant) => (
          <Row key={participant.identity} participant={participant} />
        ))}
      </ul>
    </div>
  );
}
