import { getFrontendConfig } from '@playsync/config';
import { StatisticsAdminClient } from './statistics-admin-client';

export default async function StatisticsPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  return (
    <StatisticsAdminClient apiUrl={getFrontendConfig('web').apiUrl} tournamentId={tournamentId} />
  );
}
