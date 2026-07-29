import { getFrontendConfig } from '@playsync/config';
import { overlayKinds, type OverlayKind } from '@playsync/overlay-sdk';
import { notFound } from 'next/navigation';
import { OverlayClient } from './overlay-client';

export default async function OverlayPage({
  params,
}: {
  params: Promise<{ secureToken: string; overlayKind: string }>;
}) {
  const { secureToken, overlayKind } = await params;
  if (!overlayKinds.includes(overlayKind as OverlayKind)) notFound();
  const config = getFrontendConfig('overlay');
  return (
    <OverlayClient
      apiUrl={config.apiUrl}
      secureToken={secureToken}
      overlayKind={overlayKind as OverlayKind}
    />
  );
}
