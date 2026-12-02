import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './styles.css';
import ToastProvidersClient from './providers/ToastProvidersClient';

export const metadata: Metadata = {
  title: {
    default: 'PlaySync — Every match in sync',
    template: '%s | PlaySync',
  },
  description: 'Multi-sport tournament, live scoring, and broadcast platform.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ToastProvidersClient>{children}</ToastProvidersClient>
      </body>
    </html>
  );
}
