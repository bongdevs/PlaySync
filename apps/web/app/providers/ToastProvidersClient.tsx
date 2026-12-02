'use client';

import type { ReactNode } from 'react';
import { ToastProvider } from '@playsync/ui';

export default function ToastProvidersClient({ children }: { children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}
