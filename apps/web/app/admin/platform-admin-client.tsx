'use client';

import { Badge, Button, Card, EmptyState, Input, SuperAdminShell, Table } from '@playsync/ui';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api-client';
import { EntitlementAdminClient } from './entitlement-admin-client';

type Metrics = Record<string, number>;
type Page<T> = { items: T[]; total: number; page: number; pageCount: number };
type UserRow = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  isPlatformAdmin: boolean;
  lastLoginAt: string | null;
};
type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  _count: { members: number; tournaments: number };
};
type TournamentRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  organization: { name: string };
  _count: { matches: number };
};
type SupportGrant = {
  id: string;
  reason: string;
  expiresAt: string;
  organization: { name: string };
  tournament: { name: string } | null;
};
type AuditRow = {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  actorUser: { displayName: string; email: string } | null;
};
type OperationPage = Page<Record<string, unknown>>;

const metricLabels: Record<string, string> = {
  users: 'Users',
  organizations: 'Organizations',
  tournaments: 'Tournaments',
  liveMatches: 'Live matches',
  purchases: 'Purchases',
  payments: 'Payments',
  failedJobs: 'Failed jobs',
  failedEmails: 'Failed email',
  realtimeConnections: 'Realtime connections',
  storageFiles: 'Stored files',
  storageBytes: 'Storage bytes',
  recentErrors: 'Errors (24h)',
  activeSupport: 'Support sessions',
};

function displayValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

export function PlatformAdminClient({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const [access, setAccess] = useState<'checking' | 'granted' | 'denied'>('checking');
  const [metrics, setMetrics] = useState<Metrics>({});
  const [users, setUsers] = useState<Page<UserRow>>();
  const [organizations, setOrganizations] = useState<Page<OrganizationRow>>();
  const [tournaments, setTournaments] = useState<Page<TournamentRow>>();
  const [audit, setAudit] = useState<Page<AuditRow>>();
  const [operations, setOperations] = useState<Record<string, OperationPage>>({});
  const [support, setSupport] = useState<SupportGrant[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [reauthenticated, setReauthenticated] = useState(false);
  const [supportForm, setSupportForm] = useState({
    organizationId: '',
    tournamentId: '',
    reason: '',
    durationMinutes: 30,
  });
  const [operation, setOperation] = useState({
    targetId: '',
    reason: '',
    amountOrDays: 1,
  });
  const [configuration, setConfiguration] = useState({
    codeOrKey: '',
    titleOrDescription: '',
    body: '',
    value: 10,
  });

  const query = useMemo(() => `?page=1&pageSize=25&search=${encodeURIComponent(search)}`, [search]);
  const load = useCallback(async () => {
    try {
      const resourceKeys = [
        'matches',
        'purchases',
        'payments',
        'refunds',
        'coupons',
        'jobs',
        'emails',
        'errors',
        'flags',
        'announcements',
        'notes',
      ];
      const [
        nextMetrics,
        nextUsers,
        nextOrganizations,
        nextTournaments,
        nextAudit,
        nextSupport,
        ...resourcePages
      ] = await Promise.all([
        apiRequest<Metrics>(apiUrl, '/admin/operations/dashboard'),
        apiRequest<Page<UserRow>>(apiUrl, `/admin/operations/users${query}`),
        apiRequest<Page<OrganizationRow>>(apiUrl, `/admin/operations/organizations${query}`),
        apiRequest<Page<TournamentRow>>(apiUrl, `/admin/operations/tournaments${query}`),
        apiRequest<Page<AuditRow>>(apiUrl, `/admin/operations/audit${query}`),
        apiRequest<SupportGrant[]>(apiUrl, '/admin/operations/support/active'),
        ...resourceKeys.map((key) =>
          apiRequest<OperationPage>(
            apiUrl,
            `/admin/operations/resources/${key}?page=1&pageSize=10`,
          ),
        ),
      ]);
      setMetrics(nextMetrics);
      setUsers(nextUsers);
      setOrganizations(nextOrganizations);
      setTournaments(nextTournaments);
      setAudit(nextAudit);
      setSupport(nextSupport);
      setOperations(
        Object.fromEntries(resourceKeys.map((key, index) => [key, resourcePages[index]!] as const)),
      );
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Platform operations are unavailable.');
    }
  }, [apiUrl, query]);

  useEffect(() => {
    apiRequest<{ isPlatformAdmin?: boolean }>(apiUrl, '/auth/me')
      .then((me) => setAccess(me.isPlatformAdmin ? 'granted' : 'denied'))
      .catch(() => router.replace('/auth/login'));
  }, [apiUrl, router]);

  useEffect(() => {
    if (access === 'granted') void load();
  }, [access, load]);

  async function reauthenticate() {
    try {
      await apiRequest(apiUrl, '/admin/operations/reauthenticate', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setPassword('');
      setReauthenticated(true);
      setMessage('Sensitive actions unlocked for 10 minutes.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Re-authentication failed.');
    }
  }

  async function grantSupport() {
    try {
      await apiRequest(apiUrl, '/admin/operations/support', {
        method: 'POST',
        headers: { 'x-confirm-action': 'CONFIRM' },
        body: JSON.stringify({
          ...supportForm,
          tournamentId: supportForm.tournamentId || undefined,
        }),
      });
      setMessage('Time-limited support access recorded.');
      setSupportForm((current) => ({ ...current, reason: '' }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Support access could not be granted.');
    }
  }

  async function sensitiveRequest(path: string, body: Record<string, unknown>) {
    try {
      await apiRequest(apiUrl, path, {
        method: path.includes('/status/') ? 'PATCH' : 'POST',
        headers: { 'x-confirm-action': 'CONFIRM' },
        body: JSON.stringify(body),
      });
      setMessage('Sensitive operation completed and audited.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The operation could not be completed.');
    }
  }

  const simpleRows = (items: Array<Record<string, unknown>> | undefined) =>
    (items ?? []).map((item) => ({
      name: displayValue(item.name) || displayValue(item.displayName),
      identifier: displayValue(item.slug) || displayValue(item.email),
      status: displayValue(item.status),
    }));

  if (access !== 'granted') {
    return (
      <SuperAdminShell>
        {access === 'checking' ? (
          <EmptyState title="Checking access" description="Verifying your platform role." />
        ) : (
          <EmptyState
            title="Platform administrator access required"
            description="Your account can manage its own organizations from the dashboard, but platform operations are limited to PlaySync administrators."
            action={
              <Button variant="outline" onClick={() => router.push('/dashboard')}>
                Go to dashboard
              </Button>
            }
          />
        )}
      </SuperAdminShell>
    );
  }

  return (
    <SuperAdminShell>
      {support.map((grant) => (
        <div className="ps-alert ps-alert--warning" role="status" key={grant.id}>
          Support access active for <strong>{grant.organization.name}</strong>
          {grant.tournament ? ` / ${grant.tournament.name}` : ''} until{' '}
          {new Date(grant.expiresAt).toLocaleString()}. Reason: {grant.reason}
        </div>
      ))}
      {error ? <EmptyState title="Platform operations unavailable" description={error} /> : null}
      {message ? <p role="status">{message}</p> : null}

      <Card title="Platform health" description="Live values from the local PostgreSQL projections">
        <div className="platform-metric-grid">
          {Object.entries(metricLabels).map(([key, label]) => (
            <div className="platform-metric" key={key}>
              <span>{label}</span>
              <strong>{(metrics[key] ?? 0).toLocaleString()}</strong>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Protected directory search"
        description="Passwords and credential material are never returned"
      >
        <Input
          label="Search users, organizations and tournaments"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button variant="outline" onClick={() => void load()}>
          Search
        </Button>
        <div className="platform-directory-grid">
          <Table
            caption={`Users (${users?.total ?? 0})`}
            columns={[
              { key: 'name', label: 'User' },
              { key: 'identifier', label: 'Email' },
              { key: 'status', label: 'Status' },
            ]}
            rows={simpleRows(users?.items as unknown as Array<Record<string, unknown>>)}
          />
          <Table
            caption={`Organizations (${organizations?.total ?? 0})`}
            columns={[
              { key: 'name', label: 'Organization' },
              { key: 'identifier', label: 'Slug' },
              { key: 'status', label: 'Status' },
            ]}
            rows={simpleRows(organizations?.items as unknown as Array<Record<string, unknown>>)}
          />
          <Table
            caption={`Tournaments (${tournaments?.total ?? 0})`}
            columns={[
              { key: 'name', label: 'Tournament' },
              { key: 'identifier', label: 'Slug' },
              { key: 'status', label: 'Status' },
            ]}
            rows={simpleRows(tournaments?.items as unknown as Array<Record<string, unknown>>)}
          />
        </div>
      </Card>

      <Card
        title="Sensitive action confirmation"
        description="Re-enter your password; server authorization expires after 10 minutes"
      >
        <Input
          label="Current password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button onClick={() => void reauthenticate()}>Re-authenticate</Button>
        {reauthenticated ? <Badge tone="success">Sensitive actions unlocked</Badge> : null}
      </Card>

      <Card
        title="Audited support access"
        description="Reason-required, visible and time-limited. It never changes ownership or payment permissions."
      >
        <Input
          label="Organization ID"
          value={supportForm.organizationId}
          onChange={(event) =>
            setSupportForm((current) => ({ ...current, organizationId: event.target.value }))
          }
        />
        <Input
          label="Tournament ID (optional)"
          value={supportForm.tournamentId}
          onChange={(event) =>
            setSupportForm((current) => ({ ...current, tournamentId: event.target.value }))
          }
        />
        <Input
          label="Reason (minimum 10 characters)"
          value={supportForm.reason}
          onChange={(event) =>
            setSupportForm((current) => ({ ...current, reason: event.target.value }))
          }
        />
        <Input
          label="Duration in minutes (5–120)"
          type="number"
          min="5"
          max="120"
          value={supportForm.durationMinutes}
          onChange={(event) =>
            setSupportForm((current) => ({
              ...current,
              durationMinutes: Number(event.target.value),
            }))
          }
        />
        <Button disabled={!reauthenticated} onClick={() => void grantSupport()}>
          Grant support access
        </Button>
      </Card>

      <Card
        title="Sensitive platform operations"
        description="All actions require recent re-authentication, explicit confirmation and a recorded reason"
      >
        <Input
          label="Target user, organization, tournament, payment or entitlement ID"
          value={operation.targetId}
          onChange={(event) =>
            setOperation((current) => ({ ...current, targetId: event.target.value }))
          }
        />
        <Input
          label="Reason (minimum 10 characters)"
          value={operation.reason}
          onChange={(event) =>
            setOperation((current) => ({ ...current, reason: event.target.value }))
          }
        />
        <Input
          label="Refund amount (minor units) or extension days"
          type="number"
          min="1"
          value={operation.amountOrDays}
          onChange={(event) =>
            setOperation((current) => ({
              ...current,
              amountOrDays: Number(event.target.value),
            }))
          }
        />
        <div className="button-row">
          {(['user', 'organization', 'tournament'] as const).map((kind) => (
            <Button
              key={kind}
              variant="outline"
              disabled={!reauthenticated}
              onClick={() =>
                void sensitiveRequest(
                  `/admin/operations/${kind}/${operation.targetId}/status/suspended`,
                  { reason: operation.reason },
                )
              }
            >
              Suspend {kind}
            </Button>
          ))}
          <Button
            variant="outline"
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest(
                `/admin/operations/organization/${operation.targetId}/status/active`,
                { reason: operation.reason },
              )
            }
          >
            Reactivate organization
          </Button>
          <Button
            variant="outline"
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest(`/admin/operations/entitlements/${operation.targetId}/extend`, {
                reason: operation.reason,
                days: operation.amountOrDays,
              })
            }
          >
            Extend entitlement
          </Button>
          <Button
            variant="outline"
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest(`/admin/operations/payments/${operation.targetId}/review`, {
                reason: operation.reason,
                decision: 'APPROVED',
              })
            }
          >
            Approve payment
          </Button>
          <Button
            variant="outline"
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest(`/admin/operations/payments/${operation.targetId}/refund`, {
                reason: operation.reason,
                amountMinor: operation.amountOrDays,
              })
            }
          >
            Record fake refund
          </Button>
        </div>
      </Card>

      <Card
        title="Coupons, flags and announcements"
        description="Persisted platform configuration; values below are never preview-only"
      >
        <Input
          label="Coupon code or feature-flag key"
          value={configuration.codeOrKey}
          onChange={(event) =>
            setConfiguration((current) => ({ ...current, codeOrKey: event.target.value }))
          }
        />
        <Input
          label="Title or description"
          value={configuration.titleOrDescription}
          onChange={(event) =>
            setConfiguration((current) => ({
              ...current,
              titleOrDescription: event.target.value,
            }))
          }
        />
        <Input
          label="Announcement body"
          value={configuration.body}
          onChange={(event) =>
            setConfiguration((current) => ({ ...current, body: event.target.value }))
          }
        />
        <Input
          label="Coupon percentage"
          type="number"
          min="1"
          max="100"
          value={configuration.value}
          onChange={(event) =>
            setConfiguration((current) => ({ ...current, value: Number(event.target.value) }))
          }
        />
        <div className="button-row">
          <Button
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest('/admin/operations/coupons', {
                code: configuration.codeOrKey,
                description: configuration.titleOrDescription,
                discountType: 'PERCENT',
                discountValue: configuration.value,
                currency: 'BDT',
                enabled: true,
              })
            }
          >
            Save coupon
          </Button>
          <Button
            variant="outline"
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest('/admin/operations/flags', {
                key: configuration.codeOrKey,
                description: configuration.titleOrDescription,
                enabled: true,
                rules: {},
              })
            }
          >
            Enable feature flag
          </Button>
          <Button
            variant="outline"
            disabled={!reauthenticated}
            onClick={() =>
              void sensitiveRequest('/admin/operations/announcements', {
                title: configuration.titleOrDescription,
                body: configuration.body,
                audience: 'ALL',
                status: 'PUBLISHED',
              })
            }
          >
            Publish announcement
          </Button>
        </div>
      </Card>

      <Card title="Audit log" description="Permission-filtered, paginated operational history">
        <Table
          caption={`Audit entries (${audit?.total ?? 0})`}
          columns={[
            { key: 'time', label: 'Time' },
            { key: 'action', label: 'Action' },
            { key: 'entity', label: 'Entity' },
            { key: 'actor', label: 'Actor' },
          ]}
          rows={(audit?.items ?? []).map((row) => ({
            time: new Date(row.createdAt).toLocaleString(),
            action: row.action,
            entity: row.entityType,
            actor: row.actorUser?.email ?? 'System',
          }))}
        />
      </Card>

      <Card
        title="Operational records"
        description="Paginated local records for support and platform operations"
      >
        <div className="platform-directory-grid">
          {Object.entries(operations).map(([key, page]) => (
            <Table
              key={key}
              caption={`${key.replaceAll('_', ' ')} (${page.total})`}
              columns={[
                { key: 'summary', label: 'Record' },
                { key: 'status', label: 'Status' },
              ]}
              rows={page.items.map((item) => ({
                summary:
                  displayValue(item.title) ||
                  displayValue(item.code) ||
                  displayValue(item.jobType) ||
                  displayValue(item.subject) ||
                  displayValue(item.message) ||
                  displayValue(item.providerReference) ||
                  displayValue(item.id),
                status:
                  displayValue(item.status) ||
                  displayValue(item.enabled) ||
                  displayValue(item.severity) ||
                  'Recorded',
              }))}
            />
          ))}
        </div>
      </Card>

      <EntitlementAdminClient apiUrl={apiUrl} embedded />
    </SuperAdminShell>
  );
}
