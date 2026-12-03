import { getFrontendConfig } from '@playsync/config';
import { notFound } from 'next/navigation';
import { AuthForm } from './auth-form';

const modes = ['login', 'register', 'forgot-password', 'reset-password', 'verify-email'] as const;

export default async function AuthModePage({
  params,
  searchParams,
}: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  const [{ mode }, query] = await Promise.all([params, searchParams]);
  if (!modes.includes(mode as (typeof modes)[number])) notFound();
  return (
    <AuthForm
      mode={mode as (typeof modes)[number]}
      token={query.token ?? ''}
      next={query.next?.startsWith('/') && !query.next.startsWith('//') ? query.next : '/dashboard'}
      apiUrl={getFrontendConfig('web').apiUrl}
    />
  );
}
