import { getFrontendConfig } from '@playsync/config';
import { PublicPlayerClient } from './public-player-client';

export default async function PlayerPage({
  params,
}: {
  params: Promise<{ slug: string; playerId: string }>;
}) {
  const { slug, playerId } = await params;
  return (
    <PublicPlayerClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} playerId={playerId} />
  );
}
