import { getFrontendConfig } from '@playsync/config';
import { TournamentEntitlementClient } from './tournament-entitlement-client';

export default async function TournamentEntitlementPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <TournamentEntitlementClient
      apiUrl={getFrontendConfig('web').apiUrl}
      tournamentId={tournamentId}
    />
  );
}
