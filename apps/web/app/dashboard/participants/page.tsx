import { getFrontendConfig } from '@playsync/config';
import { ParticipantsClient } from './participants-client';

export default function ParticipantsPage() {
  return <ParticipantsClient apiUrl={getFrontendConfig('web').apiUrl} />;
}
