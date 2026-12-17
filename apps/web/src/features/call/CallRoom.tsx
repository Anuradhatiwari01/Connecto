'use client';

import {
  StartAudio,
  RoomAudioRenderer,
  useConnectionState,
  useParticipants,
  useTrackToggle,
  useTracks,
} from '@livekit/components-react';
import { ConnectionState, Track } from 'livekit-client';
import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { primaryButton } from '@/components/ui/button-styles';
import { ControlBar, type SidePanel } from './ControlBar';
import { describeToggleError } from './device-problem';
import { localFirst } from './grid-layout';
import { LeaveDialog } from './LeaveDialog';
import { PagedGrid } from './PagedGrid';
import { ParticipantsPanel } from './ParticipantsPanel';
import { ParticipantTile } from './ParticipantTile';
import { useEndMeeting } from './use-end-meeting';

const CAMERA_TRACKS = [{ source: Track.Source.Camera, withPlaceholder: true }];

function canShareScreen(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
}

/**
 * The call itself. It must be rendered inside <LiveKitRoom>, because every hook here reads the
 * room from that context.
 */
export function CallRoom({
  title,
  meetingId,
  canEndForAll,
  problem,
  onProblem,
  onEndingChange,
  onLeave,
}: {
  title: string;
  meetingId: string;
  canEndForAll: boolean;
  /** A camera or microphone message, from a failed start or toggle. */
  problem: string | null;
  onProblem: (message: string | null) => void;
  /**
   * Called around the host ending the meeting. Ending closes the room, which disconnects the host
   * as well, and that must not be shown as "the host ended it".
   */
  onEndingChange: (ending: boolean) => void;
  onLeave: () => void;
}) {
  const state = useConnectionState();
  const reconnecting =
    state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting;
  const connecting = state === ConnectionState.Connecting;

  const participants = useParticipants();
  const trackRefs = useTracks(CAMERA_TRACKS);
  const tiles = localFirst(trackRefs, (ref) => ref.participant.isLocal).map((ref) => ({
    key: ref.participant.identity,
    node: <ParticipantTile trackRef={ref} reconnecting={reconnecting} />,
  }));

  const mic = useTrackToggle({
    source: Track.Source.Microphone,
    onDeviceError: (error) => onProblem(describeToggleError(error, 'microphone')),
  });
  const camera = useTrackToggle({
    source: Track.Source.Camera,
    onDeviceError: (error) => onProblem(describeToggleError(error, 'camera')),
  });
  const share = useTrackToggle({
    source: Track.Source.ScreenShare,
    onDeviceError: (error) => onProblem(describeToggleError(error, 'screen')),
  });

  const [panel, setPanel] = useState<SidePanel | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leaveRef = useRef<HTMLButtonElement>(null);
  const end = useEndMeeting(meetingId);

  function endForEveryone() {
    onEndingChange(true);
    end.mutate(undefined, { onSuccess: onLeave, onError: () => onEndingChange(false) });
  }

  return (
    <section aria-label="Consultation" className="glass space-y-4 rounded-card p-4 md:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-[22px] leading-7 font-bold text-purple-800">{title}</h2>
        <p className="text-base text-ink">
          {participants.length} {participants.length === 1 ? 'person' : 'people'} in the call
        </p>
      </header>

      {(connecting || reconnecting) && (
        <p role="status" className="flex items-center gap-2 font-semibold text-purple-800">
          <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {reconnecting ? 'Reconnecting...' : 'Connecting...'}
        </p>
      )}

      <div className={panel ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]' : undefined}>
        <PagedGrid tiles={tiles} dimmed={reconnecting} />
        {panel && (
          <aside
            aria-label={panel === 'chat' ? 'Chat' : 'Participants'}
            className="glass-strong rounded-card p-4"
          >
            {panel === 'participants' ? (
              <ParticipantsPanel participants={participants} />
            ) : (
              <>
                <h3 className="text-lg font-semibold text-purple-800">Chat</h3>
                <p className="mt-2 text-base text-ink">Chat is not available yet.</p>
              </>
            )}
          </aside>
        )}
      </div>

      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="font-medium text-danger">{problem}</p>
          <button
            type="button"
            onClick={() => onProblem(null)}
            className="min-h-11 rounded-pill px-4 font-semibold text-purple-800 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Shown only when the browser has blocked sound until the person taps. */}
      <StartAudio label="Turn on sound" className={primaryButton} />
      <RoomAudioRenderer />

      <div className="flex justify-center">
        <ControlBar
          micOn={mic.enabled}
          cameraOn={camera.enabled}
          sharing={share.enabled}
          canShare={canShareScreen()}
          panel={panel}
          onToggleMic={() => void mic.toggle()}
          onToggleCamera={() => void camera.toggle()}
          onToggleShare={() => void share.toggle()}
          onTogglePanel={(next) => setPanel((current) => (current === next ? null : next))}
          onLeave={() => setLeaving(true)}
          leaveRef={leaveRef}
        />
      </div>

      <LeaveDialog
        open={leaving}
        onOpenChange={setLeaving}
        canEndForAll={canEndForAll}
        ending={end.isPending}
        error={end.isError ? 'Could not end the consultation. Try again.' : null}
        onLeave={onLeave}
        onEndForAll={endForEveryone}
        returnFocusTo={leaveRef}
      />
    </section>
  );
}
