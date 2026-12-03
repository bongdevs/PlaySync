import { getFrontendConfig } from '@playsync/config';
import { FootballAdminClient } from './football-admin-client';

export default async function FootballAdminPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <FootballAdminClient
      apiUrl={getFrontendConfig('web').apiUrl}
      scorerUrl={getFrontendConfig('scorer').appUrl}
      tournamentId={tournamentId}
    />
  );
}
