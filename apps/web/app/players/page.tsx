import { getFrontendConfig } from '@playsync/config';
import type { Metadata } from 'next';
import { PlayersClient } from './players-client';

export const metadata: Metadata = {
  title: 'Players',
  description: 'Find cricket and football players by name or PlaySync ID and see their records.',
};

export default function PlayersPage() {
  return <PlayersClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
