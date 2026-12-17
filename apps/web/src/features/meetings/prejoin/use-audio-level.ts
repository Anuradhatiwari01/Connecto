'use client';

import { useEffect, useState } from 'react';

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  // Safari before 14.1 only has the prefixed name.
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext
  );
}

/** How often the level is read. Fast enough to look live, slow enough to stay cheap. */
const INTERVAL_MS = 50;
/** Speech sits well below full scale, so the raw level is stretched to fill the meter. */
const GAIN = 4;
/** Changes smaller than this are not worth a re-render. */
const STEP = 0.03;

/** The microphone's loudness, 0 (silent) to 1, or 0 when there is no audio to measure. */
export function useAudioLevel(stream: MediaStream | null): number {
  const [level, setLevel] = useState(0);
  const hasAudio = !!stream && stream.getAudioTracks().length > 0;

  useEffect(() => {
    const Context = audioContextClass();
    if (!stream || !hasAudio || !Context) return;

    const context = new Context();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    // Some browsers start the context suspended until a gesture. Capturing already counts in most.
    void context.resume().catch(() => undefined);

    const samples = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < INTERVAL_MS) return;
      last = now;
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        const centred = (sample - 128) / 128;
        sum += centred * centred;
      }
      const next = Math.min(1, Math.sqrt(sum / samples.length) * GAIN);
      setLevel((previous) => (Math.abs(previous - next) < STEP ? previous : next));
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      void context.close();
    };
  }, [stream, hasAudio]);

  return hasAudio ? level : 0;
}
