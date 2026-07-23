import { getFrontendConfig } from '@playsync/config';
import { DashboardClient } from './dashboard-client';

export default function DashboardPage() {
  return <DashboardClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
