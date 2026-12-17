'use client';

import { Check, Link as LinkIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { secondaryButton } from '@/components/ui/button-styles';

type State = 'idle' | 'copied' | 'failed';

/** Copies a join link. The result is announced, and shown in words, not by colour alone. */
export function CopyLinkButton({ url, title }: { url: string; title: string }) {
  const [state, setState] = useState<State>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      // No clipboard permission, or an insecure page. The link is shown so it can be copied by hand.
      setState('failed');
    }
    timer.current = setTimeout(() => setState('idle'), 4000);
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy join link for ${title}`}
        className={secondaryButton}
      >
        {state === 'copied' ? (
          <Check className="size-5" aria-hidden="true" />
        ) : (
          <LinkIcon className="size-5" aria-hidden="true" />
        )}
        {state === 'copied' ? 'Copied' : 'Copy link'}
      </button>
      <span role="status" className="text-sm text-ink">
        {state === 'copied' && 'Link copied.'}
        {state === 'failed' && (
          <>
            Could not copy. Select the link and copy it: <span className="break-all">{url}</span>
          </>
        )}
      </span>
    </span>
  );
}
