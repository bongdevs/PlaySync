'use client';

import { AuthenticationShell, Button } from '@playsync/ui';
import Link from 'next/link';
import { useState } from 'react';

type Status = 'idle' | 'working' | 'done' | 'error';

export function UnsubscribeResponse({ apiUrl, token }: { apiUrl: string; token: string }) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  async function unsubscribe() {
    setStatus('working');
    setError('');
    try {
      // The endpoint is authorized by the signed token alone, so no session or CSRF is needed.
      const response = await fetch(`${apiUrl}/notifications/unsubscribe`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || 'Could not update your email preferences.');
      }
      setStatus('done');
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Could not update your email preferences.',
      );
      setStatus('error');
    }
  }

  return (
    <AuthenticationShell
      title="Stop email notifications"
      description="You will stop receiving PlaySync notification emails. Account and security emails, such as password resets, still arrive."
    >
      <div className="auth-workflow">
        {!token ? (
          <p className="form-notice form-notice--error" role="alert">
            This unsubscribe link is incomplete. Open the link from the email again.
          </p>
        ) : null}
        {error ? (
          <p className="form-notice form-notice--error" role="alert">
            {error}
          </p>
        ) : null}
        {status === 'done' ? (
          <p className="form-notice form-notice--success" role="status">
            You are unsubscribed from notification emails. You can turn them back on from your
            dashboard at any time.
          </p>
        ) : (
          <Button
            disabled={!token}
            loading={status === 'working'}
            onClick={() => void unsubscribe()}
          >
            Unsubscribe
          </Button>
        )}
        <Link href="/dashboard">Manage notification preferences</Link>
      </div>
    </AuthenticationShell>
  );
}
