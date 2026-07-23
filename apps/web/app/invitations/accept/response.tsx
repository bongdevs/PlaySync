'use client';

import { AuthenticationShell, Button } from '@playsync/ui';
import Link from 'next/link';
import { useState } from 'react';
import { apiRequest } from '../../lib/api-client';

export function InvitationResponse({ apiUrl, token }: { apiUrl: string; token: string }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function respond(action: 'accept' | 'reject') {
    try {
      const result = await apiRequest<{ accepted: boolean }>(apiUrl, `/invitations/${action}`, {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setMessage(result.accepted ? 'Invitation accepted.' : 'Invitation rejected.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not process invitation.');
    }
  }
  return (
    <AuthenticationShell
      title="Organization invitation"
      description="Sign in with the invited email before responding."
    >
      <div className="auth-workflow">
        {!token ? (
          <p className="form-notice form-notice--error">The invitation token is missing.</p>
        ) : null}
        {error ? (
          <p className="form-notice form-notice--error" role="alert">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="form-notice form-notice--success" role="status">
            {message}
          </p>
        ) : null}
        <div className="auth-links">
          <Button disabled={!token} onClick={() => void respond('accept')}>
            Accept invitation
          </Button>
          <Button disabled={!token} variant="outline" onClick={() => void respond('reject')}>
            Reject
          </Button>
        </div>
        <Link href="/auth/login">Sign in first</Link>
      </div>
    </AuthenticationShell>
  );
}
