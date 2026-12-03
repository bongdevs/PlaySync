import { getFrontendConfig } from '@playsync/config';
import { HomeClient } from './home-client';

export default function HomePage() {
  return <HomeClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
