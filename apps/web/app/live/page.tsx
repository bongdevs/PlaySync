import { getFrontendConfig } from '@playsync/config';
import type { Metadata } from 'next';
import { LiveClient } from './live-client';

export const metadata: Metadata = {
  title: 'Live matches — PlaySync',
  description: 'Every cricket and football match being scored live on PlaySync right now.',
};

export default function LivePage() {
  return <LiveClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
