import { getFrontendConfig } from '@playsync/config';
import { FixtureManagerClient } from './fixture-manager-client';
import { ToastProvider } from '@playsync/ui';

export default async function FixtureManagerPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  const webConfig = getFrontendConfig('web');
  return (
    <ToastProvider>
      <FixtureManagerClient
        apiUrl={webConfig.apiUrl}
        scorerUrl={getFrontendConfig('scorer').appUrl}
        tournamentId={tournamentId}
      />
    </ToastProvider>
  );
}
