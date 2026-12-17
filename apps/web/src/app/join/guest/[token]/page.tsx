import { GuestJoin } from '@/features/guest';

export default async function GuestJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestJoin token={token} />;
}
