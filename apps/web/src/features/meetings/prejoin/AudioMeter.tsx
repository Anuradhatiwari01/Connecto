/** A bar that grows with the microphone's loudness. Its length, not its colour, carries the level. */
export function AudioMeter({ level, active }: { level: number; active: boolean }) {
  const percent = Math.round((active ? level : 0) * 100);
  return (
    <div className="space-y-2">
      <p id="mic-level-label" className="font-semibold text-purple-800">
        Microphone level
      </p>
      <div
        role="meter"
        aria-labelledby="mic-level-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-3 overflow-hidden rounded-pill bg-purple-100"
      >
        <div
          style={{ width: `${percent}%` }}
          className="h-full rounded-pill bg-purple-600 transition-[width] duration-100 ease-out motion-reduce:transition-none"
        />
      </div>
      <p className="text-sm text-ink">
        {active ? 'Say something to test it. The bar should move.' : 'Your microphone is off.'}
      </p>
    </div>
  );
}
