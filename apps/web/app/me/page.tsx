import { getFrontendConfig } from '@playsync/config';
import type { Metadata } from 'next';
import { MyProfilesClient } from './my-profiles-client';

export const metadata: Metadata = { title: 'My player profiles' };

export default function MyProfilesPage() {
  return <MyProfilesClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
