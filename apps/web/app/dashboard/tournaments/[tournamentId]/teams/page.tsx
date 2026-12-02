import { getFrontendConfig } from '@playsync/config';
import { TournamentTeamsClient } from './tournament-teams-client';

export default async function TournamentTeamsPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <TournamentTeamsClient apiUrl={getFrontendConfig('web').apiUrl} tournamentId={tournamentId} />
  );
}
