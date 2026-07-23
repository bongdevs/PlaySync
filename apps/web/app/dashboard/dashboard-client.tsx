'use client';

import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  Select,
  Skeleton,
} from '@playsync/ui';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../lib/api-client';

type Membership = { id: string; name: string; slug: string; roles: string[] };
type CurrentUser = {
  id: string;
  email: string;
  displayName: string;
  memberships: Membership[];
  activeOrganizationId: string | null;
};
type Member = {
  id: string;
  user: { id: string; email: string; displayName: string };
  roles: Array<{ role: { code: string; name: string } }>;
};
type Session = {
  id: string;
  status: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
};
const roleOptions = [
  'OWNER',
  'ADMIN',
  'TOURNAMENT_MANAGER',
  'SCORER',
  'STREAM_OPERATOR',
  'TEAM_MANAGER',
  'VIEWER',
].map((value) => ({ value, label: value.replaceAll('_', ' ') }));

export function DashboardClient({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser>();
  const [members, setMembers] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      setUser(me);
      const organizationId = me.activeOrganizationId;
      const [sessionData, memberData] = await Promise.all([
        apiRequest<Session[]>(apiUrl, '/auth/sessions'),
        organizationId
          ? apiRequest<Member[]>(apiUrl, `/organizations/${organizationId}/members`)
          : Promise.resolve([]),
      ]);
      setSessions(sessionData);
      setMembers(memberData);
    } catch {
      router.replace('/auth/login');
    }
  }, [apiUrl, router]);

  useEffect(() => {
    void load();
  }, [load]);
  const active = user?.memberships.find(({ id }) => id === user.activeOrganizationId);

  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await action(async () => {
      const organization = await apiRequest<{ id: string }>(apiUrl, '/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name: data.get('name'),
          slug: data.get('slug'),
          locale: 'en',
          timezone: 'Asia/Dhaka',
        }),
      });
      await apiRequest(apiUrl, '/organizations/switch', {
        method: 'POST',
        body: JSON.stringify({ organizationId: organization.id }),
      });
    }, 'Organization created.');
  }

  if (!user) {
    return (
      <OrganizerDashboardShell>
        <Skeleton lines={6} />
      </OrganizerDashboardShell>
    );
  }

  return (
    <OrganizerDashboardShell>
      <Breadcrumb
        items={[{ label: 'Workspace', href: '/dashboard' }, { label: 'Access & members' }]}
      />
      <div className="dashboard-intro">
        <div>
          <h2>Hello, {user.displayName}</h2>
          <p>Manage your local PlaySync workspace, members, and signed-in devices.</p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void action(
              () => apiRequest(apiUrl, '/auth/logout', { method: 'POST', body: '{}' }),
              'Signed out.',
            ).then(() => router.replace('/auth/login'))
          }
        >
          Sign out
        </Button>
      </div>
      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="form-notice form-notice--success" role="status">
          {notice}
        </p>
      ) : null}

      {!active ? (
        <Card
          title="Create your organization"
          description="Your first organization makes you its owner."
        >
          <form
            className="settings-form"
            onSubmit={(event) => {
              void createOrganization(event);
            }}
          >
            <Input name="name" label="Organization name" required minLength={2} />
            <Input
              name="slug"
              label="URL slug"
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              hint="Lowercase letters, numbers, and hyphens."
            />
            <Button type="submit" loading={busy}>
              Create organization
            </Button>
          </form>
        </Card>
      ) : (
        <>
          <Card title="Active organization" description={`Signed in as ${user.email}`}>
            <form
              className="settings-form"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void action(
                  () =>
                    apiRequest(apiUrl, `/organizations/${active.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ name: data.get('name') }),
                    }),
                  'Organization profile updated.',
                );
              }}
            >
              <Select
                label="Workspace"
                value={active.id}
                options={user.memberships.map(({ id, name }) => ({ value: id, label: name }))}
                onChange={(event) =>
                  void action(
                    () =>
                      apiRequest(apiUrl, '/organizations/switch', {
                        method: 'POST',
                        body: JSON.stringify({ organizationId: event.target.value }),
                      }),
                    'Active organization changed.',
                  )
                }
              />
              <Input name="name" label="Organization name" defaultValue={active.name} required />
              <Button type="submit" loading={busy}>
                Save profile
              </Button>
            </form>
          </Card>

          <Card
            title="Invite a member"
            description="Mailpit receives the real SMTP invitation locally."
          >
            <form
              className="settings-form"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void action(
                  () =>
                    apiRequest(apiUrl, `/organizations/${active.id}/invitations`, {
                      method: 'POST',
                      body: JSON.stringify({
                        email: data.get('email'),
                        roleCode: data.get('roleCode'),
                      }),
                    }),
                  'Invitation sent to Mailpit.',
                );
              }}
            >
              <Input name="email" type="email" label="Email address" required />
              <Select name="roleCode" label="Role" options={roleOptions} defaultValue="VIEWER" />
              <Button type="submit" loading={busy}>
                Send invitation
              </Button>
            </form>
          </Card>

          <Card
            title="Members"
            description="Role changes and removal are enforced by tenant policies."
          >
            {members.length ? (
              <div className="management-list">
                {members.map((member) => {
                  const role = member.roles[0]?.role.code ?? 'VIEWER';
                  return (
                    <div className="management-row" key={member.id}>
                      <div>
                        <strong>{member.user.displayName}</strong>
                        <small>{member.user.email}</small>
                      </div>
                      <Badge tone={role === 'OWNER' ? 'brand' : 'neutral'}>
                        {role.replaceAll('_', ' ')}
                      </Badge>
                      <Select
                        aria-label={`Role for ${member.user.displayName}`}
                        options={roleOptions}
                        defaultValue={role}
                        onChange={(event) =>
                          void action(
                            () =>
                              apiRequest(
                                apiUrl,
                                `/organizations/${active.id}/members/${member.id}/role`,
                                {
                                  method: 'PATCH',
                                  body: JSON.stringify({ roleCode: event.target.value }),
                                },
                              ),
                            'Member role updated.',
                          )
                        }
                      />
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          if (window.confirm(`Remove ${member.user.displayName}?`)) {
                            void action(
                              () =>
                                apiRequest(
                                  apiUrl,
                                  `/organizations/${active.id}/members/${member.id}`,
                                  { method: 'DELETE', body: '{}' },
                                ),
                              'Member removed.',
                            );
                          }
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No members found"
                description="Invite a member to this organization."
              />
            )}
          </Card>
        </>
      )}

      <Card
        title="Devices and sessions"
        description="Revoke one device or every session except this one."
      >
        <div className="management-list">
          {sessions.map((session) => (
            <div className="management-row" key={session.id}>
              <div>
                <strong>
                  {session.current ? 'This device' : (session.userAgent ?? 'Unknown device')}
                </strong>
                <small>
                  {session.ipAddress ?? 'Local address'} · expires{' '}
                  {new Date(session.expiresAt).toLocaleDateString()}
                </small>
              </div>
              <Badge tone={session.status === 'ACTIVE' ? 'success' : 'neutral'}>
                {session.status}
              </Badge>
              {session.status === 'ACTIVE' ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() =>
                    void action(
                      () =>
                        apiRequest(apiUrl, `/auth/sessions/${session.id}`, {
                          method: 'DELETE',
                          body: '{}',
                        }),
                      'Session revoked.',
                    )
                  }
                >
                  Revoke
                </Button>
              ) : null}
            </div>
          ))}
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void action(
              () =>
                apiRequest(apiUrl, '/auth/sessions/revoke-others', { method: 'POST', body: '{}' }),
              'Other sessions revoked.',
            )
          }
        >
          Revoke all other sessions
        </Button>
      </Card>
    </OrganizerDashboardShell>
  );
}
