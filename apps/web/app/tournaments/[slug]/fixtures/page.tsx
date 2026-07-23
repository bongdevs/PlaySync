import { getFrontendConfig } from '@playsync/config';
import { PublicFixturesClient } from './public-fixtures-client';

export default async function PublicFixturesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublicFixturesClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} />;
}
