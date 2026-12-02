import { getFrontendConfig } from '@playsync/config';
import { TeamSquadClient } from './team-squad-client';

export default async function TeamSquadPage({
  params,
}: {
  params: Promise<{ tournamentId: string; teamId: string }>;
}) {
  const { tournamentId, teamId } = await params;
  return (
    <TeamSquadClient
      apiUrl={getFrontendConfig('web').apiUrl}
      tournamentId={tournamentId}
      teamId={teamId}
    />
  );
}
