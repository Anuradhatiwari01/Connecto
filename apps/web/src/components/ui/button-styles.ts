const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-pill px-6 font-semibold transition-[filter,background-color] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50';

/** The main action on a screen: the purple gradient. */
export const primaryButton = `${base} bg-[image:var(--grad-primary)] text-white shadow-btn hover:brightness-110`;

/** A second action beside a primary one. */
export const secondaryButton = `${base} border border-purple-200 bg-white text-purple-800 hover:bg-purple-100`;

/** Confirms something that cannot be undone, such as cancelling a consultation. */
export const dangerButton = `${base} bg-danger text-white shadow-btn hover:brightness-110`;

/** The fill shared by text inputs: the strong glass the DESIGN spec lists for inputs. */
export const inputClass =
  'glass-strong min-h-12 w-full rounded-input px-4 text-base text-ink placeholder:text-ink-muted';
