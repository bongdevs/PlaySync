import { getFrontendConfig } from '@playsync/config';
import type { Metadata } from 'next';
import { UnsubscribeResponse } from './response';

export const metadata: Metadata = { title: 'Email preferences', robots: { index: false } };

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = '' } = await searchParams;
  return <UnsubscribeResponse apiUrl={getFrontendConfig('web').apiUrl} token={token} />;
}
