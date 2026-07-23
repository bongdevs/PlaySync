import { getFrontendConfig } from '@playsync/config';
import { PublicTournamentClient } from './public-tournament-client';

export default async function PublicTournamentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublicTournamentClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} />;
}
