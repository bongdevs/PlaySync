import { getFrontendConfig } from '@playsync/config';
import type { Metadata } from 'next';
import { PlayerProfileClient } from './player-profile-client';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  return { title: `Player ${decodeURIComponent(code).toUpperCase()}` };
}

export default async function PlayerProfilePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <PlayerProfileClient
      apiUrl={getFrontendConfig('web').apiUrl}
      code={decodeURIComponent(code).toUpperCase()}
    />
  );
}
