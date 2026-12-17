'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { inputClass, primaryButton } from '@/components/ui/button-styles';
import { parseJoinInput } from './join-input';

/** Join with a code or a pasted link. Nothing is sent from here: the join page does the checking. */
export function JoinByCodeForm() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = parseJoinInput(value);
    if (!code) {
      setError('That is not a consultation code or link. A code looks like k3mq-x7dp-2wzn-hb4a.');
      return;
    }
    setError(undefined);
    router.push(`/join/${code}`);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <label htmlFor="join-input" className="block font-semibold text-purple-800">
        Join with a code or link
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          id="join-input"
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'join-input-error' : undefined}
          placeholder="k3mq-x7dp-2wzn-hb4a"
          className={inputClass}
        />
        <button type="submit" className={primaryButton}>
          Join
        </button>
      </div>
      {error && (
        <p id="join-input-error" role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
