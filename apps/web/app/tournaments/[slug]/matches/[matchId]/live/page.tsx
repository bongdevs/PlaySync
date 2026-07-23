import { getFrontendConfig } from '@playsync/config';
import { PublicLiveClient } from './public-live-client';

export default async function LiveMatchPage({
  params,
}: {
  params: Promise<{ slug: string; matchId: string }>;
}) {
  const { slug, matchId } = await params;
  return (
    <PublicLiveClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} matchId={matchId} />
  );
}
