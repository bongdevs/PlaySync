import { getFrontendConfig } from '@playsync/config';
import { OverlayStudioClient } from './studio-client';

export default async function OverlayStudioPage({
  params,
}: {
  params: Promise<{ tournamentId: string }>;
}) {
  const { tournamentId } = await params;
  const web = getFrontendConfig('web');
  return (
    <OverlayStudioClient
      apiUrl={web.apiUrl}
      overlayUrl={getFrontendConfig('overlay').appUrl}
      tournamentId={tournamentId}
    />
  );
}
