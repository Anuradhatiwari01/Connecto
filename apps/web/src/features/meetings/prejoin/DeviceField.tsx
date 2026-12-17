import { secondaryButton, inputClass } from '@/components/ui/button-styles';
import type { DeviceState } from './use-media-preview';

/** The device picker for one kind of device, and the reason when it cannot be used. */
export function DeviceField({
  id,
  label,
  device,
  onSelect,
  onRetry,
}: {
  id: string;
  label: string;
  device: DeviceState;
  onSelect: (deviceId: string) => void;
  onRetry: () => void;
}) {
  return (
    <div className="space-y-2">
      {device.options.length > 0 && (
        <>
          <label htmlFor={id} className="block font-semibold text-purple-800">
            {label}
          </label>
          <select
            id={id}
            value={device.deviceId ?? ''}
            onChange={(event) => onSelect(event.target.value)}
            className={inputClass}
          >
            {/* Before a device is chosen, so the box is not left showing a different one. */}
            {device.deviceId === undefined && (
              <option value="" disabled>
                Default
              </option>
            )}
            {device.options.map((option) => (
              <option key={option.deviceId} value={option.deviceId}>
                {option.label}
              </option>
            ))}
          </select>
        </>
      )}
      {device.problem && (
        <div className="space-y-2">
          <p role="alert" className="text-sm font-medium text-danger">
            {device.problem.message}
          </p>
          {device.problem.kind !== 'unsupported' && (
            <button type="button" onClick={onRetry} className={secondaryButton}>
              Try {label.toLowerCase()} again
            </button>
          )}
        </div>
      )}
    </div>
  );
}
