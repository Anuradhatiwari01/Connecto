import { create } from 'zustand';

interface NoteDrafts {
  /**
   * Text typed but not yet known to be saved, by meeting. It outlives the panel, so closing the
   * panel or a failed request does not lose it. An entry is removed once it has been saved.
   */
  drafts: Record<string, string>;
  edit(meetingId: string, text: string): void;
  discard(meetingId: string): void;
}

export const useNoteDrafts = create<NoteDrafts>()((set) => ({
  drafts: {},
  edit: (meetingId, text) => set((s) => ({ drafts: { ...s.drafts, [meetingId]: text } })),
  discard: (meetingId) =>
    set((s) => {
      const drafts = { ...s.drafts };
      delete drafts[meetingId];
      return { drafts };
    }),
}));
