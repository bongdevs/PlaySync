import { getFrontendConfig } from '@playsync/config';
import { TournamentDetailClient } from './tournament-detail-client';

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <TournamentDetailClient apiUrl={getFrontendConfig('web').apiUrl} tournamentId={tournamentId} />
  );
}
