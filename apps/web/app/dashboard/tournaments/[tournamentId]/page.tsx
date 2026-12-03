import { getFrontendConfig } from '@playsync/config';
import { TournamentOverviewClient } from './tournament-overview-client';

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <TournamentOverviewClient
      apiUrl={getFrontendConfig('web').apiUrl}
      scorerUrl={getFrontendConfig('scorer').appUrl}
      tournamentId={tournamentId}
    />
  );
}
