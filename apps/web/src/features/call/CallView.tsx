'use client';

import { LiveKitRoom } from '@livekit/components-react';
import { DisconnectReason, type RoomOptions } from 'livekit-client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { CallRoom } from './CallRoom';
import { describeDeviceFailure } from './device-problem';
import { describeDisconnect, type DisconnectNotice } from './disconnect';
import type { CallSession } from './session-store';

// Constants, not inline objects: LiveKitRoom treats a changed option as a reason to reconnect.
// Adaptive stream and dynacast send only the video that is actually being looked at.
const ROOM_OPTIONS: RoomOptions = { adaptiveStream: true, dynacast: true };

/** Off, the default device, or the one chosen on pre-join. */
function captureOption(enabled: boolean, deviceId: string | undefined) {
  if (!enabled) return false;
  return deviceId ? { deviceId } : true;
}

type Exit = { kind: 'left' } | { kind: 'ended'; notice: DisconnectNotice };

export function CallCard({ children }: { children: ReactNode }) {
  return (
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">{children}</section>
  );
}

/**
 * The call, for whoever is in it. It connects with the room session it is given, shows the room,
 * and reports how the call ended: the person left (`onLeft`), or it ended some other way, which
 * `renderEnded` explains. `onExit` runs for either, so the caller can drop the room token, which
 * is of no further use. Where to go afterwards is the caller's: a member goes home, a guest has
 * no home to go to.
 */
export function CallView({
  session,
  canEndForAll,
  canTakeNotes,
  onLeft,
  onExit,
  renderEnded,
}: {
  session: CallSession;
  canEndForAll: boolean;
  canTakeNotes: boolean;
  onLeft: () => void;
  onExit?: () => void;
  renderEnded: (notice: DisconnectNotice) => ReactNode;
}) {
  const [exit, setExit] = useState<Exit | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const endingOwnCall = useRef(false);

  // The callbacks are read when the call exits, so a new function each render does not matter.
  const callbacks = useRef({ onLeft, onExit });
  useEffect(() => {
    callbacks.current = { onLeft, onExit };
  });
  useEffect(() => {
    if (!exit) return;
    callbacks.current.onExit?.();
    if (exit.kind === 'left') callbacks.current.onLeft();
  }, [exit]);

  // Memoised: a new object each render would make LiveKitRoom change the device.
  const { micEnabled, cameraEnabled, audioDeviceId, videoDeviceId } = session;
  const audio = useMemo(
    () => captureOption(micEnabled, audioDeviceId),
    [micEnabled, audioDeviceId],
  );
  const video = useMemo(
    () => captureOption(cameraEnabled, videoDeviceId),
    [cameraEnabled, videoDeviceId],
  );

  if (exit?.kind === 'left') {
    return (
      <p role="status" className="text-base text-ink">
        Leaving...
      </p>
    );
  }

  if (exit?.kind === 'ended') {
    return <>{renderEnded(exit.notice)}</>;
  }

  const ended = (reason?: DisconnectReason) => {
    // Pressing Leave unmounts the room, which reports CLIENT_INITIATED. That is not news.
    if (reason === DisconnectReason.CLIENT_INITIATED) return;
    // The host ending the meeting closes the room around themselves too. They are just leaving.
    if (endingOwnCall.current) {
      setExit({ kind: 'left' });
      return;
    }
    setExit({ kind: 'ended', notice: describeDisconnect(reason) });
  };

  return (
    <LiveKitRoom
      serverUrl={session.url}
      token={session.token}
      connect
      audio={audio}
      video={video}
      options={ROOM_OPTIONS}
      onDisconnected={ended}
      onError={() => ended(DisconnectReason.JOIN_FAILURE)}
      onMediaDeviceFailure={(failure, kind) => setProblem(describeDeviceFailure(failure, kind))}
    >
      <CallRoom
        title={session.title ?? 'Consultation'}
        meetingId={session.meetingId}
        canEndForAll={canEndForAll}
        canTakeNotes={canTakeNotes}
        problem={problem}
        onProblem={setProblem}
        onEndingChange={(ending) => {
          endingOwnCall.current = ending;
        }}
        onLeave={() => setExit({ kind: 'left' })}
      />
    </LiveKitRoom>
  );
}
