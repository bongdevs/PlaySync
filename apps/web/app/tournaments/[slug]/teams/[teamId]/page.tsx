import { getFrontendConfig } from '@playsync/config';
import { PublicTeamClient } from './public-team-client';

export default async function TeamPage({
  params,
}: {
  params: Promise<{ slug: string; teamId: string }>;
}) {
  const { slug, teamId } = await params;
  return <PublicTeamClient apiUrl={getFrontendConfig('web').apiUrl} slug={slug} teamId={teamId} />;
}
