import { getFrontendConfig } from '@playsync/config';
import type { Metadata } from 'next';
import { PlayerProfileDashboardClient } from './player-profile-client';

export const metadata: Metadata = { title: 'Player profile' };

export default function PlayerProfileDashboardPage() {
  return <PlayerProfileDashboardClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
