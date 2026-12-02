import { getFrontendConfig } from '@playsync/config';
import { PublicStatisticsClient } from './public-statistics-client';

export default async function StandingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PublicStatisticsClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} />;
}
