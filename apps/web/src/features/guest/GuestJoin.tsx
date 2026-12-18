'use client';

import { useMutation } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { primaryButton, secondaryButton } from '@/components/ui/button-styles';
import { CallView, type CallSession } from '@/features/call';
import { ChatTransportProvider } from '@/features/chat';
import { DENIED_MESSAGE, PreJoinPanel } from '@/features/meetings';
import { WaitingScreen } from '@/features/waiting';
import { ApiError } from '@/lib/api/errors';
import { joinAsGuest, type GuestJoinResponse } from './guest-api';
import { useGuestChatTransport } from './guest-chat';
import { INVITE_TOKEN } from './guest-name';
import { describeGuestJoinProblem, isDeadEnd } from './guest-problem';
import { GuestMessage } from './GuestMessage';
import { NameForm } from './NameForm';

type Step = 'name' | 'prejoin' | 'waiting' | 'call' | 'left';

/** What a successful join leaves in memory: the room session for the call, and the chat credential. */
interface Joined {
  session: CallSession;
  credential: string;
  participantId: string;
}

/** What is kept while the host has not let the guest in: the chat credential and the device choices. */
interface Held {
  meetingId: string;
  credential: string;
  choices: object;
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
          canTakeNotes={false}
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
 * What /join/guest/<token> shows: the name, the pre-join check, the waiting room if the host has
 * one, then the call. The room token and the chat credential live in this component's state and
 * nowhere else (not in storage, not in the address), so closing the tab drops them. The link
 * itself stays good for another try.
 */
export function GuestJoin({ token }: { token: string }) {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [joined, setJoined] = useState<Joined | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  // Something that went wrong while waiting: the host refused, or asking again failed.
  const [failure, setFailure] = useState<unknown>(null);

  const join = useMutation({
    mutationFn: ({ guestName }: { guestName: string }) => joinAsGuest(token, guestName),
  });
  const credential = held?.credential;
  const getWaitingToken = useMemo(
    () => (credential ? () => Promise.resolve(credential) : null),
    [credential],
  );

  // A token that cannot be one is answered like an unknown link, without a request.
  if (!INVITE_TOKEN.test(token)) {
    const problem = describeGuestJoinProblem(null);
    return <GuestMessage alert title="This link does not work" message={problem.message} />;
  }

  const error = join.isError ? join.error : failure;
  const problem = error ? describeGuestJoinProblem(error) : null;
  if (problem && isDeadEnd(problem)) {
    return <GuestMessage alert title={problem.title} message={problem.message} />;
  }

  if (step === 'waiting' && held && getWaitingToken) {
    if (problem) {
      return (
        <GuestMessage alert title={problem.title} message={problem.message}>
          <button
            type="button"
            onClick={() => {
              join.reset();
              setFailure(null);
            }}
            className={primaryButton}
          >
            Try again
          </button>
        </GuestMessage>
      );
    }
    return (
      <WaitingScreen
        meetingId={held.meetingId}
        getToken={getWaitingToken}
        rejoin={() => joinAsGuest(token, name).then((result) => result.status)}
        onAdmitted={() =>
          join.mutate(
            { guestName: name },
            {
              onSuccess: (response) => {
                if (response.status === 'waiting') return;
                setJoined(toJoined(response, held.choices));
                setHeld(null);
                setStep('call');
              },
            },
          )
        }
        onDenied={() => setFailure(new ApiError(403, DENIED_MESSAGE))}
        onProblem={setFailure}
        onCancel={() => {
          setHeld(null);
          setStep('left');
        }}
      />
    );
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
                // The call connects its own devices. Release these so the camera light goes out first.
                release();
                if (response.status === 'waiting') {
                  setHeld({
                    meetingId: response.meetingId,
                    credential: response.guestToken,
                    choices,
                  });
                  setStep('waiting');
                  return;
                }
                setJoined(toJoined(response, choices));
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
