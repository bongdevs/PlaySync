import { getFrontendConfig } from '@playsync/config';
import { ScorerClient } from './scorer-client';

export default function ScorerPage() {
  return (
    <ScorerClient
      apiUrl={getFrontendConfig('scorer').apiUrl}
      webUrl={getFrontendConfig('web').appUrl}
    />
  );
}
