import { getFrontendConfig } from '@playsync/config';
import { PlatformAdminClient } from './platform-admin-client';

export default function AdminPage() {
  return <PlatformAdminClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
