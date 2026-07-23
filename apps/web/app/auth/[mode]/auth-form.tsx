'use client';

import { AuthenticationShell, Button, Input, Select } from '@playsync/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api-client';

type Mode = 'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email';
const content: Record<Mode, { title: string; description: string }> = {
  login: { title: 'Welcome back', description: 'Sign in to your PlaySync workspace.' },
  register: { title: 'Create your account', description: 'Start a local tournament workspace.' },
  'forgot-password': {
    title: 'Reset your password',
    description: 'We will send a secure Mailpit link.',
  },
  'reset-password': {
    title: 'Choose a new password',
    description: 'This link works once and expires quickly.',
  },
  'verify-email': {
    title: 'Verify your email',
    description: 'Confirm the address used for your account.',
  },
};

export function AuthForm({ mode, token, apiUrl }: { mode: Mode; token: string; apiUrl: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const data = new FormData(event.currentTarget);
    try {
      if (mode === 'login') {
        await apiRequest(apiUrl, '/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: data.get('email'), password: data.get('password') }),
        });
        router.push('/dashboard');
        router.refresh();
        return;
      }
      if (mode === 'register') {
        const result = await apiRequest<{ message: string }>(apiUrl, '/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            displayName: data.get('displayName'),
            email: data.get('email'),
            password: data.get('password'),
            locale: data.get('locale'),
          }),
        });
        setMessage(result.message);
      } else if (mode === 'forgot-password') {
        const result = await apiRequest<{ message: string }>(apiUrl, '/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: data.get('email') }),
        });
        setMessage(result.message);
      } else if (mode === 'reset-password') {
        const result = await apiRequest<{ message: string }>(apiUrl, '/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token, password: data.get('password') }),
        });
        setMessage(result.message);
      } else {
        const result = await apiRequest<{ message: string }>(apiUrl, '/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ token }),
        });
        setMessage(result.message);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthenticationShell {...content[mode]}>
      <form
        className="auth-workflow"
        onSubmit={(event) => {
          void submit(event);
        }}
        noValidate
      >
        {mode === 'register' ? (
          <Input name="displayName" label="Display name" minLength={2} required />
        ) : null}
        {['login', 'register', 'forgot-password'].includes(mode) ? (
          <Input name="email" label="Email address" type="email" autoComplete="email" required />
        ) : null}
        {['login', 'register', 'reset-password'].includes(mode) ? (
          <Input
            name="password"
            label={mode === 'reset-password' ? 'New password' : 'Password'}
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={mode === 'login' ? 1 : 12}
            hint={
              mode === 'login'
                ? undefined
                : 'At least 12 characters with upper/lowercase letters and a number.'
            }
            required
          />
        ) : null}
        {mode === 'register' ? (
          <Select
            name="locale"
            label="Language"
            options={[
              { label: 'English', value: 'en' },
              { label: 'বাংলা', value: 'bn' },
            ]}
          />
        ) : null}
        {['reset-password', 'verify-email'].includes(mode) && !token ? (
          <p className="form-notice form-notice--error" role="alert">
            The link is missing its token.
          </p>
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
        <Button
          type="submit"
          size="lg"
          loading={busy}
          disabled={!token && ['reset-password', 'verify-email'].includes(mode)}
        >
          {mode === 'login'
            ? 'Sign in'
            : mode === 'register'
              ? 'Create account'
              : mode === 'forgot-password'
                ? 'Send reset link'
                : mode === 'reset-password'
                  ? 'Update password'
                  : 'Verify email'}
        </Button>
        <nav className="auth-links" aria-label="Authentication links">
          {mode !== 'login' ? (
            <Link href="/auth/login">Sign in</Link>
          ) : (
            <Link href="/auth/register">Create account</Link>
          )}
          {mode === 'login' ? <Link href="/auth/forgot-password">Forgot password?</Link> : null}
        </nav>
      </form>
    </AuthenticationShell>
  );
}
