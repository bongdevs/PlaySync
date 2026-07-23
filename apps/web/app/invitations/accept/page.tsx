import { getFrontendConfig } from '@playsync/config';
import { InvitationResponse } from './response';

export default async function InvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = '' } = await searchParams;
  return <InvitationResponse apiUrl={getFrontendConfig('web').apiUrl} token={token} />;
}
