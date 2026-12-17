'use client';

import { useState, type FormEvent } from 'react';

import { inputClass, primaryButton } from '@/components/ui/button-styles';
import { checkGuestName, MAX_GUEST_NAME_LENGTH } from './guest-name';

/** The first step for a guest: the name the others in the call will see. Nothing is sent from here. */
export function NameForm({
  initialName = '',
  onContinue,
}: {
  initialName?: string;
  onContinue: (name: string) => void;
}) {
  const [value, setValue] = useState(initialName);
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    const check = checkGuestName(value);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(undefined);
    onContinue(check.name);
  }

  return (
    <section className="glass max-w-xl space-y-5 rounded-card p-6 md:p-8">
      <header className="space-y-1">
        <h2 className="text-[22px] leading-7 font-bold text-purple-800">Join the consultation</h2>
        <p className="text-base text-ink">
          You have been invited as a guest. Next you can check your camera and microphone.
        </p>
      </header>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="guest-name" className="block font-semibold text-purple-800">
            Your name
          </label>
          <input
            id="guest-name"
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoComplete="name"
            maxLength={MAX_GUEST_NAME_LENGTH * 2}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'guest-name-hint guest-name-error' : 'guest-name-hint'}
            className={inputClass}
          />
          <p id="guest-name-hint" className="text-sm text-ink">
            The others in the call will see this name.
          </p>
          {error && (
            <p id="guest-name-error" role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
        </div>
        <button type="submit" className={primaryButton}>
          Continue
        </button>
      </form>
    </section>
  );
}
