'use client';

import { Mic, MicOff, Video, VideoOff } from 'lucide-react';
import type { ReactNode } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { cn } from '@/lib/utils';
import type { JoinProblem } from '../join-problem';
import { AudioMeter } from './AudioMeter';
import { DeviceField } from './DeviceField';
import { PreviewTile } from './PreviewTile';
import { useAudioLevel } from './use-audio-level';
import { useMediaPreview, type DeviceState } from './use-media-preview';

function ToggleButton({
  label,
  on,
  disabled,
  onClick,
  OnIcon,
  OffIcon,
}: {
  label: string;
  on: boolean;
  disabled: boolean;
  onClick: () => void;
  OnIcon: typeof Mic;
  OffIcon: typeof Mic;
}) {
  const Icon = on ? OnIcon : OffIcon;
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(on ? secondaryButton : primaryButton, 'min-w-36')}
    >
      <Icon className="size-5" aria-hidden="true" />
      {label}
      <span aria-hidden="true" className="font-normal">
        {on ? 'On' : 'Off'}
      </span>
    </button>
  );
}

const isLive = (device: DeviceState) => device.status === 'live';

/** What the person chose here, for the call to start with. */
export interface PreJoinChoices {
  micEnabled: boolean;
  cameraEnabled: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
}

/**
 * The step before the call: check your camera and microphone, then join. Camera and microphone
 * problems never stop someone from joining. It does not know how joining works: it hands the
 * choices to `onJoin`, which asks for a room token and, once it has one, calls `release` so the
 * devices are let go before the call connects its own. Members and guests both use it.
 */
export function PreJoinPanel({
  title,
  name,
  joining,
  problem,
  onJoin,
  secondaryAction,
}: {
  /** The meeting's title, if known. */
  title?: string;
  /** Shown on the preview tile while the camera is off. */
  name?: string;
  joining: boolean;
  problem: JoinProblem | null;
  onJoin: (choices: PreJoinChoices, release: () => void) => void;
  /** Beside the join button: a cancel link for a member, a way back to the name for a guest. */
  secondaryAction?: ReactNode;
}) {
  const media = useMediaPreview();
  const { camera, microphone } = media;
  const level = useAudioLevel(isLive(microphone) ? microphone.stream : null);

  const cameraOn = isLive(camera);
  const micOn = isLive(microphone);

  function joinNow() {
    onJoin(
      {
        micEnabled: micOn,
        cameraEnabled: cameraOn,
        audioDeviceId: microphone.deviceId,
        videoDeviceId: camera.deviceId,
      },
      media.stopAll,
    );
  }

  return (
    <section className="glass max-w-4xl space-y-6 rounded-card p-6 md:p-8">
      <header className="space-y-1">
        <h2 className="text-[22px] leading-7 font-bold text-purple-800">Ready to join?</h2>
        {title && <p className="text-base text-ink">{title}</p>}
      </header>
      <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <PreviewTile stream={cameraOn ? camera.stream : null} name={name} micMuted={!micOn} />
          <div className="flex flex-wrap gap-3">
            <ToggleButton
              label="Microphone"
              on={micOn}
              disabled={microphone.status === 'problem'}
              onClick={() => media.toggle('microphone')}
              OnIcon={Mic}
              OffIcon={MicOff}
            />
            <ToggleButton
              label="Camera"
              on={cameraOn}
              disabled={camera.status === 'problem'}
              onClick={() => media.toggle('camera')}
              OnIcon={Video}
              OffIcon={VideoOff}
            />
          </div>
        </div>

        <div className="space-y-5">
          <DeviceField
            id="camera-select"
            label="Camera"
            device={camera}
            onSelect={(id) => media.select('camera', id)}
            onRetry={() => media.retry('camera')}
          />
          <DeviceField
            id="microphone-select"
            label="Microphone"
            device={microphone}
            onSelect={(id) => media.select('microphone', id)}
            onRetry={() => media.retry('microphone')}
          />
          <AudioMeter level={level} active={micOn} />
        </div>
      </div>

      <p role="status" className="text-base text-ink">
        You will join with your microphone {micOn ? 'on' : 'off'} and your camera{' '}
        {cameraOn ? 'on' : 'off'}.
        {(camera.problem || microphone.problem) &&
          ' You can still join, and turn them on from the call.'}
      </p>

      {problem && (
        <div role="alert" className="space-y-1">
          <p className="font-semibold text-danger">{problem.title}</p>
          <p className="text-base text-ink">{problem.message}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={joinNow} disabled={joining} className={primaryButton}>
          {joining ? 'Joining...' : 'Join now'}
        </button>
        {secondaryAction}
      </div>
    </section>
  );
}
