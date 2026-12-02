'use client';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  Select,
  Skeleton,
} from '@playsync/ui';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../lib/api-client';

type Membership = {
  id: string;
  name: string;
  slug: string;
  roles: string[];
  deletionRequestedAt: string | null;
  deletionScheduledFor: string | null;
};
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
type NotificationItem = {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};
type NotificationPage = { items: NotificationItem[]; total: number };
type NotificationPreferences = { emailEnabled: boolean; inAppEnabled: boolean };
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
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>({
    emailEnabled: true,
    inAppEnabled: true,
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      setUser(me);
      const organizationId = me.activeOrganizationId;
      const [sessionData, memberData, notificationData, preferenceData] = await Promise.all([
        apiRequest<Session[]>(apiUrl, '/auth/sessions'),
        organizationId
          ? apiRequest<Member[]>(apiUrl, `/organizations/${organizationId}/members`)
          : Promise.resolve([]),
        organizationId
          ? apiRequest<NotificationPage>(apiUrl, `/organizations/${organizationId}/notifications`)
          : Promise.resolve({ items: [], total: 0 }),
        organizationId
          ? apiRequest<NotificationPreferences>(
              apiUrl,
              `/organizations/${organizationId}/notifications/preferences`,
            )
          : Promise.resolve({ emailEnabled: true, inAppEnabled: true }),
      ]);
      setSessions(sessionData);
      setMembers(memberData);
      setNotifications(notificationData.items);
      setNotificationPreferences(preferenceData);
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

  async function downloadOrganizationExport(organization: Membership) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const bundle = await apiRequest<unknown>(apiUrl, `/organizations/${organization.id}/export`);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `playsync-${organization.slug}-export.json`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice('Organization export downloaded.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The export could not be created.');
    } finally {
      setBusy(false);
    }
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
      <section className="management-hero management-hero--overview">
        <div>
          <Badge tone="brand">Organizer command center</Badge>
          <h1>Welcome back, {user.displayName}.</h1>
          <p>
            Keep your organization, competition staff, notifications and account security under
            control from one organized workspace.
          </p>
        </div>
        <div className="management-hero__actions">
          <Link
            className="ps-button ps-button--primary ps-button--md"
            href="/dashboard/tournaments"
          >
            Manage tournaments
          </Link>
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
        <dl className="management-summary">
          <div>
            <dt>Organizations</dt>
            <dd>{user.memberships.length}</dd>
          </div>
          <div>
            <dt>Members</dt>
            <dd>{members.length}</dd>
          </div>
          <div>
            <dt>Unread alerts</dt>
            <dd>{notifications.filter(({ readAt }) => !readAt).length}</dd>
          </div>
          <div>
            <dt>Active sessions</dt>
            <dd>{sessions.filter(({ status }) => status === 'ACTIVE').length}</dd>
          </div>
        </dl>
      </section>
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
          <nav className="resource-subnav dashboard-section-nav" aria-label="Dashboard sections">
            <a href="#organization">Organization</a>
            <a href="#members">Members</a>
            <a href="#notifications">Notifications</a>
            <a href="#security">Security</a>
          </nav>
          <Card
            id="organization"
            className="dashboard-section"
            title="Active organization"
            description={`Signed in as ${user.email}`}
          >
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
            className="dashboard-section"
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
            id="members"
            className="dashboard-section"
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

          {active.roles.includes('OWNER') ? (
            <Card
              className="dashboard-section"
              title="Organization data and deletion"
              description="Owners can download a complete audited export or schedule deletion with a seven-day recovery window."
            >
              <div className="management-list">
                <form
                  className="management-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    const memberIdValue = data.get('memberId');
                    const memberId = typeof memberIdValue === 'string' ? memberIdValue : '';
                    const passwordValue = data.get('password');
                    const password = typeof passwordValue === 'string' ? passwordValue : '';
                    const target = members.find((member) => member.id === memberId);
                    if (!target) return;
                    if (
                      !window.confirm(
                        `Make ${target.user.displayName} the owner of ${active.name}? You will become an administrator.`,
                      )
                    )
                      return;
                    void action(
                      () =>
                        apiRequest(apiUrl, `/organizations/${active.id}/ownership-transfer`, {
                          method: 'POST',
                          body: JSON.stringify({
                            memberId,
                            password,
                          }),
                        }),
                      `Ownership transferred to ${target.user.displayName}.`,
                    ).then(() => form.reset());
                  }}
                >
                  <div>
                    <strong>Transfer ownership</strong>
                    <small>
                      The chosen member becomes the owner and you become an administrator.
                    </small>
                  </div>
                  <Select
                    name="memberId"
                    label="New owner"
                    required
                    options={[
                      { value: '', label: 'Choose a member' },
                      ...members
                        .filter((member) => member.user.id !== user.id)
                        .map((member) => ({
                          value: member.id,
                          label: `${member.user.displayName} (${member.user.email})`,
                        })),
                    ]}
                    defaultValue=""
                  />
                  <Input
                    name="password"
                    type="password"
                    label="Your password"
                    autoComplete="current-password"
                    required
                  />
                  <Button type="submit" variant="outline" loading={busy}>
                    Transfer ownership
                  </Button>
                </form>
                <div className="management-row">
                  <div>
                    <strong>Organization export</strong>
                    <small>
                      Download members, tournaments, matches, events, files, and audit data.
                    </small>
                  </div>
                  <Button
                    variant="outline"
                    loading={busy}
                    onClick={() => void downloadOrganizationExport(active)}
                  >
                    Download JSON export
                  </Button>
                </div>
                <div className="management-row">
                  <div>
                    <strong>
                      {active.deletionScheduledFor ? 'Deletion scheduled' : 'Delete organization'}
                    </strong>
                    <small>
                      {active.deletionScheduledFor
                        ? `Scheduled for ${new Date(active.deletionScheduledFor).toLocaleString()}. You can cancel before then.`
                        : 'This schedules deletion in seven days; it does not erase data immediately.'}
                    </small>
                  </div>
                  {active.deletionScheduledFor ? (
                    <Button
                      variant="outline"
                      loading={busy}
                      onClick={() =>
                        void action(
                          () =>
                            apiRequest(apiUrl, `/organizations/${active.id}/deletion/cancel`, {
                              method: 'POST',
                              body: '{}',
                            }),
                          'Organization deletion cancelled.',
                        )
                      }
                    >
                      Cancel deletion
                    </Button>
                  ) : (
                    <Button
                      variant="danger"
                      loading={busy}
                      onClick={() => {
                        const confirmation = window.prompt(
                          `Type ${active.name} to schedule this organization for deletion.`,
                        );
                        if (confirmation !== active.name) {
                          if (confirmation !== null) setError('Organization name did not match.');
                          return;
                        }
                        void action(
                          () =>
                            apiRequest(apiUrl, `/organizations/${active.id}`, {
                              method: 'DELETE',
                              body: '{}',
                            }),
                          'Organization deletion scheduled. You have seven days to cancel.',
                        );
                      }}
                    >
                      Schedule deletion
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ) : null}

          <Card
            id="notifications"
            className="dashboard-section"
            title="Notifications"
            description="Match updates are delivered in-app and through the configured local SMTP provider."
          >
            <form
              className="settings-form"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void action(
                  () =>
                    apiRequest(apiUrl, `/organizations/${active.id}/notifications/preferences`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        emailEnabled: data.get('emailEnabled') === 'on',
                        inAppEnabled: data.get('inAppEnabled') === 'on',
                      }),
                    }),
                  'Notification preferences updated.',
                );
              }}
            >
              <label>
                <input
                  name="inAppEnabled"
                  type="checkbox"
                  defaultChecked={notificationPreferences.inAppEnabled}
                  key={`in-app-${String(notificationPreferences.inAppEnabled)}`}
                />{' '}
                In-app match notifications
              </label>
              <label>
                <input
                  name="emailEnabled"
                  type="checkbox"
                  defaultChecked={notificationPreferences.emailEnabled}
                  key={`email-${String(notificationPreferences.emailEnabled)}`}
                />{' '}
                Email match notifications
              </label>
              <Button type="submit" loading={busy}>
                Save notification preferences
              </Button>
            </form>
            {notifications.length ? (
              <div className="management-list">
                {notifications.map((notification) => (
                  <div className="management-row" key={notification.id}>
                    <div>
                      <strong>{notification.title}</strong>
                      <small>
                        {notification.body} · {new Date(notification.createdAt).toLocaleString()}
                      </small>
                    </div>
                    <Badge tone={notification.readAt ? 'neutral' : 'brand'}>
                      {notification.readAt ? 'Read' : 'New'}
                    </Badge>
                    {!notification.readAt ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void action(
                            () =>
                              apiRequest(
                                apiUrl,
                                `/organizations/${active.id}/notifications/${notification.id}/read`,
                                { method: 'POST', body: '{}' },
                              ),
                            'Notification marked as read.',
                          )
                        }
                      >
                        Mark read
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No notifications"
                description="Match lifecycle updates will appear here."
              />
            )}
          </Card>
        </>
      )}

      <Card
        id="security"
        className="dashboard-section"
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
