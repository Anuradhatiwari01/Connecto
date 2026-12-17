'use client';

import { useMutation } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { CallView, type CallSession } from '@/features/call';
import { ChatTransportProvider } from '@/features/chat';
import { PreJoinPanel } from '@/features/meetings';
import { joinAsGuest, type GuestJoinResponse } from './guest-api';
import { useGuestChatTransport } from './guest-chat';
import { INVITE_TOKEN } from './guest-name';
import { describeGuestJoinProblem, isDeadEnd } from './guest-problem';
import { GuestMessage } from './GuestMessage';
import { NameForm } from './NameForm';

type Step = 'name' | 'prejoin' | 'call' | 'left';

/** What a successful join leaves in memory: the room session for the call, and the chat credential. */
interface Joined {
  session: CallSession;
  credential: string;
  participantId: string;
}

function toJoined(response: GuestJoinResponse, choices: object): Joined {
  return {
    credential: response.guestToken,
    participantId: response.participantId,
    session: {
      meetingId: response.meetingId,
      // The call store is keyed by a join code. A guest has none and does not use that store.
      code: '',
      role: response.role,
      token: response.token,
      url: response.url,
      roomName: response.roomName,
      expiresAt: response.expiresAt,
      micEnabled: false,
      cameraEnabled: false,
      ...choices,
    },
  };
}

function InCall({
  joined,
  onLeft,
  onRejoin,
}: {
  joined: Joined;
  onLeft: () => void;
  onRejoin: () => void;
}) {
  const [chatEnded, setChatEnded] = useState(false);
  const onSessionEnded = useCallback(() => setChatEnded(true), []);
  const transport = useGuestChatTransport({
    credential: joined.credential,
    participantId: joined.participantId,
    onSessionEnded,
  });

  return (
    <ChatTransportProvider transport={transport}>
      <div className="space-y-4">
        {chatEnded && (
          <p role="alert" className="glass rounded-card p-4 font-medium text-danger">
            Your guest access has ended, so chat is no longer available. Ask the host for a new link
            if you need it.
          </p>
        )}
        <CallView
          session={joined.session}
          canEndForAll={false}
          onLeft={onLeft}
          renderEnded={(notice) => (
            <GuestMessage title={notice.title} message={notice.message}>
              {notice.canRejoin && (
                <button type="button" onClick={onRejoin} className={primaryButton}>
                  Rejoin
                </button>
              )}
            </GuestMessage>
          )}
        />
      </div>
    </ChatTransportProvider>
  );
}

/**
 * What /join/guest/<token> shows: the name, the pre-join check, then the call. The room token and
 * the chat credential live in this component's state and nowhere else (not in storage, not in the
 * address), so closing the tab drops them. The link itself stays good for another try.
 */
export function GuestJoin({ token }: { token: string }) {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [joined, setJoined] = useState<Joined | null>(null);

  const join = useMutation({
    mutationFn: ({ guestName }: { guestName: string }) => joinAsGuest(token, guestName),
  });

  // A token that cannot be one is answered like an unknown link, without a request.
  if (!INVITE_TOKEN.test(token)) {
    const problem = describeGuestJoinProblem(null);
    return <GuestMessage alert title="This link does not work" message={problem.message} />;
  }

  const problem = join.isError ? describeGuestJoinProblem(join.error) : null;
  if (problem && isDeadEnd(problem)) {
    return <GuestMessage alert title={problem.title} message={problem.message} />;
  }

  if (step === 'call' && joined) {
    return (
      <InCall
        joined={joined}
        onLeft={() => {
          setJoined(null);
          setStep('left');
        }}
        onRejoin={() => {
          setJoined(null);
          join.reset();
          setStep('prejoin');
        }}
      />
    );
  }

  if (step === 'left') {
    return (
      <GuestMessage
        title="You left the consultation"
        message="You can close this page, or join again with the same link."
      >
        <button type="button" onClick={() => setStep('prejoin')} className={primaryButton}>
          Join again
        </button>
      </GuestMessage>
    );
  }

  if (step === 'prejoin') {
    return (
      <PreJoinPanel
        name={name}
        joining={join.isPending}
        problem={problem}
        secondaryAction={
          <button
            type="button"
            onClick={() => {
              join.reset();
              setStep('name');
            }}
            className={secondaryButton}
          >
            Change name
          </button>
        }
        onJoin={(choices, release) =>
          join.mutate(
            { guestName: name },
            {
              onSuccess: (response) => {
                setJoined(toJoined(response, choices));
                // The call connects its own devices. Release these so the camera light goes out first.
                release();
                setStep('call');
              },
            },
          )
        }
      />
    );
  }

  return (
    <NameForm
      initialName={name}
      onContinue={(next) => {
        setName(next);
        setStep('prejoin');
      }}
    />
  );
}
