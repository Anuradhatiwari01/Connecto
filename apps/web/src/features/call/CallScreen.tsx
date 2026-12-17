'use client';

import { LiveKitRoom } from '@livekit/components-react';
import { DisconnectReason, type RoomOptions } from 'livekit-client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { CallRoom } from './CallRoom';
import { describeDeviceFailure } from './device-problem';
import { describeDisconnect, type DisconnectNotice } from './disconnect';
import { useCallSession } from './session-store';

// Constants, not inline objects: LiveKitRoom treats a changed option as a reason to reconnect.
// Adaptive stream and dynacast send only the video that is actually being looked at.
const ROOM_OPTIONS: RoomOptions = { adaptiveStream: true, dynacast: true };

/** Off, the default device, or the one chosen on pre-join. */
function captureOption(enabled: boolean, deviceId: string | undefined) {
  if (!enabled) return false;
  return deviceId ? { deviceId } : true;
}

type Exit = { kind: 'left' } | { kind: 'ended'; notice: DisconnectNotice };

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section className="glass max-w-2xl space-y-4 rounded-card p-6 md:p-8">{children}</section>
  );
}

/**
 * The call screen. It connects with the token pre-join left in memory. With no token (a reload,
 * or a link opened directly) it sends the person to pre-join for a fresh one.
 */
export function CallScreen({ code }: { code: string }) {
  const router = useRouter();
  const session = useCallSession((state) => state.session);
  const clear = useCallSession((state) => state.clear);
  const [exit, setExit] = useState<Exit | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const endingOwnCall = useRef(false);

  const missing = session === null || session.code !== code;

  useEffect(() => {
    if (missing && exit === null) router.replace(`/join/${code}`);
  }, [missing, exit, router, code]);

  // Whatever way the call ended, the room token is of no further use. Drop it.
  useEffect(() => {
    if (exit) clear();
  }, [exit, clear]);

  useEffect(() => {
    if (exit?.kind === 'left') router.push('/');
  }, [exit, router]);

  // Memoised: a new object each render would make LiveKitRoom change the device.
  const micEnabled = session?.micEnabled ?? false;
  const cameraEnabled = session?.cameraEnabled ?? false;
  const audioDeviceId = session?.audioDeviceId;
  const videoDeviceId = session?.videoDeviceId;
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
    return (
      <Card>
        <h2 className="text-[22px] leading-7 font-bold text-purple-800">{exit.notice.title}</h2>
        <p className="text-base text-ink">{exit.notice.message}</p>
        <div className="flex flex-wrap gap-3">
          {exit.notice.canRejoin && (
            <Link href={`/join/${code}`} className={primaryButton}>
              Rejoin
            </Link>
          )}
          <Link href="/" className={exit.notice.canRejoin ? secondaryButton : primaryButton}>
            Back to home
          </Link>
        </div>
      </Card>
    );
  }

  if (missing) {
    return (
      <p role="status" className="text-base text-ink">
        Taking you back to check your camera and microphone...
      </p>
    );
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
        canEndForAll={session.role === 'host'}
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
