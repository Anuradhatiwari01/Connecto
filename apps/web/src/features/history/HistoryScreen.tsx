import { PastMeetings } from './PastMeetings';

/** The page behind "Past consultations". */
export function HistoryScreen() {
  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-[22px] leading-7 font-bold text-purple-800">Past consultations</h2>
      <PastMeetings />
    </div>
  );
}
