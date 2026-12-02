import { getFrontendConfig } from '@playsync/config';
import { TournamentResourcesClient } from './tournament-resources-client';

export default async function TournamentResourcesPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <TournamentResourcesClient
      apiUrl={getFrontendConfig('web').apiUrl}
      tournamentId={tournamentId}
    />
  );
}
