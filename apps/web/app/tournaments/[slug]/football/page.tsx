import { getFrontendConfig } from '@playsync/config';
import { PublicFootballClient } from './public-football-client';

export default async function FootballTournamentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublicFootballClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} />;
}
