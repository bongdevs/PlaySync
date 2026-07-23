import { getFrontendConfig } from '@playsync/config';
import { TournamentListClient } from './tournament-list-client';

export default function TournamentDashboardPage() {
  return <TournamentListClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
