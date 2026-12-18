'use client';

import {
  StartAudio,
  RoomAudioRenderer,
  useConnectionState,
  useParticipants,
  useTrackToggle,
  useTracks,
  VideoTrack,
} from '@livekit/components-react';
import { ConnectionState, Track } from 'livekit-client';
import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { primaryButton } from '@/components/ui/button-styles';
import { ChatPanel } from '@/features/chat';
import { NotePad } from '@/features/notes';
import { useWaitingList, waitingAnnouncement, WaitingList } from '@/features/waiting';
import { ControlBar, type SidePanel } from './ControlBar';
import { describeToggleError, SCREEN_SHARE_UNSUPPORTED } from './device-problem';
import { localFirst } from './grid-layout';
import { LeaveDialog } from './LeaveDialog';
import { PagedGrid } from './PagedGrid';
import { chooseShare, sharingAnnouncement, type ShareInfo } from './share-layout';
import { ShareChooser, ShareLayout, ShareStageView } from './ShareLayout';
import { HostNotice } from './HostNotice';
import { ParticipantsPanel } from './ParticipantsPanel';
import { ParticipantTile } from './ParticipantTile';
import { QuickToolsRow } from './QuickToolsRow';
import { SideSheet } from './SideSheet';
import { useEndMeeting } from './use-end-meeting';
import { useHostControls } from './use-host-controls';
import { useHostNotice } from './use-host-notice';

const CAMERA_TRACKS = [{ source: Track.Source.Camera, withPlaceholder: true }];
const SCREEN_TRACKS = [Track.Source.ScreenShare];

const PANEL_LABELS: Record<SidePanel, string> = {
  participants: 'Participants',
  chat: 'Chat',
  notes: 'Note pad',
};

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
  canTakeNotes,
  problem,
  onProblem,
  onEndingChange,
  onLeave,
}: {
  title: string;
  meetingId: string;
  canEndForAll: boolean;
  /** Notes belong to members. A guest has none, so the Note pad is not offered. */
  canTakeNotes: boolean;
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

  const [pickedShare, setPickedShare] = useState<string | null>(null);
  const shareRefs = useTracks(SCREEN_TRACKS).map((ref) => ({
    ref,
    id: ref.participant.identity,
    name: ref.participant.name || ref.participant.identity,
    isLocal: ref.participant.isLocal,
  }));
  const shares: ShareInfo[] = shareRefs;
  const shown = chooseShare(shareRefs, pickedShare);

  // In the side strip the tiles are small, so they use the compact placeholder.
  const tiles = localFirst(trackRefs, (ref) => ref.participant.isLocal).map((ref) => ({
    key: ref.participant.identity,
    node: <ParticipantTile trackRef={ref} reconnecting={reconnecting} compact={shown !== null} />,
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
  const waiting = useWaitingList(meetingId, canEndForAll);
  const hostControls = useHostControls(meetingId);
  const selfMuting = useRef(false);
  const hostNotice = useHostNotice(selfMuting);

  async function toggleMic() {
    onProblem(null);
    selfMuting.current = true;
    try {
      await mic.toggle();
    } finally {
      selfMuting.current = false;
    }
  }

  function toggleCamera() {
    onProblem(null);
    void camera.toggle();
  }

  // The control bar and the Share screen tile do the same thing.
  function toggleShare() {
    // A new attempt starts clean: an old "did not start" message must not outlive a success.
    onProblem(null);
    // Phones and some browsers cannot share. Say so, rather than a button that does nothing.
    if (!share.enabled && !canShareScreen()) onProblem(SCREEN_SHARE_UNSUPPORTED);
    else void share.toggle();
  }

  function endForEveryone() {
    onEndingChange(true);
    end.mutate(undefined, { onSuccess: onLeave, onError: () => onEndingChange(false) });
  }

  return (
    <div className="space-y-4">
      <section aria-label="Consultation" className="glass space-y-4 rounded-card p-4 md:p-6">
        <header className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="text-[22px] leading-7 font-bold text-purple-800">{title}</h2>
          <p className="text-base text-ink">
            {participants.length} {participants.length === 1 ? 'person' : 'people'} in the call
          </p>
        </header>

        <p aria-live="polite" className="sr-only">
          {sharingAnnouncement(shares)}
        </p>
        <p aria-live="polite" className="sr-only">
          {waitingAnnouncement(waiting.entries)}
        </p>

        {(connecting || reconnecting) && (
          <p role="status" className="flex items-center gap-2 font-semibold text-purple-800">
            <Loader2
              className="size-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {reconnecting ? 'Reconnecting...' : 'Connecting...'}
          </p>
        )}

        {hostNotice.notice && (
          <HostNotice
            kind={hostNotice.notice}
            micOn={mic.enabled}
            cameraOn={camera.enabled}
            onTurnOnMic={() => void toggleMic()}
            onTurnOffCamera={toggleCamera}
            onDismiss={hostNotice.dismiss}
          />
        )}

        {/* The side sheet is laid over this area, so the video does not change size when it opens. */}
        <div className="relative">
          {shown ? (
            <ShareLayout
              dimmed={reconnecting}
              strip={tiles}
              chooser={
                <ShareChooser shares={shares} selectedId={shown.id} onSelect={setPickedShare} />
              }
              stage={
                <ShareStageView
                  share={shown}
                  onStop={() => void share.toggle()}
                  video={<VideoTrack trackRef={shown.ref} className="size-full object-contain" />}
                />
              }
            />
          ) : (
            <PagedGrid tiles={tiles} dimmed={reconnecting} />
          )}
          {panel && (
            <SideSheet label={PANEL_LABELS[panel]} onClose={() => setPanel(null)}>
              {panel === 'participants' ? (
                <ParticipantsPanel
                  participants={participants}
                  host={
                    canEndForAll
                      ? {
                          onAct: (identity, action) => hostControls.mutate({ identity, action }),
                          pending: hostControls.isPending,
                          failed: hostControls.isError,
                        }
                      : undefined
                  }
                  waiting={
                    <WaitingList
                      entries={waiting.entries}
                      pending={waiting.decide.isPending}
                      failed={waiting.decide.isError}
                      onDecide={(participantId, verb) =>
                        waiting.decide.mutate({ participantId, verb })
                      }
                    />
                  }
                />
              ) : panel === 'notes' ? (
                <NotePad meetingId={meetingId} />
              ) : (
                <ChatPanel meetingId={meetingId} />
              )}
            </SideSheet>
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
            panel={panel}
            waitingCount={waiting.entries.length}
            onToggleMic={() => void toggleMic()}
            onToggleCamera={toggleCamera}
            onToggleShare={toggleShare}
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
      <QuickToolsRow
        sharing={share.enabled}
        onToggleShare={toggleShare}
        notes={
          canTakeNotes
            ? {
                open: panel === 'notes',
                onToggle: () => setPanel((current) => (current === 'notes' ? null : 'notes')),
              }
            : null
        }
      />
    </div>
  );
}
