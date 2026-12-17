'use client';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import type { HostNoticeKind } from './use-host-notice';

/**
 * Tells someone what the host just did: muted them, or asked them to turn their camera off. It
 * offers the one step that answers it, only while that step is still needed.
 */
export function HostNotice({
  kind,
  micOn,
  cameraOn,
  onTurnOnMic,
  onTurnOffCamera,
  onDismiss,
}: {
  kind: HostNoticeKind;
  micOn: boolean;
  cameraOn: boolean;
  onTurnOnMic: () => void;
  onTurnOffCamera: () => void;
  onDismiss: () => void;
}) {
  const muted = kind === 'muted';
  const action = muted
    ? !micOn && { label: 'Turn on microphone', run: onTurnOnMic }
    : cameraOn && { label: 'Turn off camera', run: onTurnOffCamera };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-tile border border-purple-200 bg-white p-3"
    >
      <p className="font-medium text-purple-800">
        {muted
          ? 'The host turned off your microphone. You can turn it back on when you are ready.'
          : 'The host asked you to turn your camera off.'}
      </p>
      {action && (
        <button
          type="button"
          onClick={() => {
            action.run();
            onDismiss();
          }}
          className={primaryButton}
        >
          {action.label}
        </button>
      )}
      <button type="button" onClick={onDismiss} className={secondaryButton}>
        Got it
      </button>
    </div>
  );
}
