'use client';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  Table,
} from '@playsync/ui';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../../../lib/api-client';

type Plan = {
  id: string;
  code: string;
  name: string;
  enabled: boolean;
  maxMatches: number | null;
  validityDays: number;
};
type Summary = {
  entitlement: {
    id: string;
    plan: Plan;
    status: string;
    startsAt: string;
    expiresAt: string;
    maxMatches: number | null;
    usedMatches: number;
    remainingMatches: number | null;
    expired: boolean;
    /** True until paid plans launch: everything is included and nothing is limited. */
    freeMode?: boolean;
    entitlements: Record<string, boolean | number | null>;
  };
  ledger: Array<{
    id: string;
    type: string;
    matchDelta: number;
    usedMatchesAfter: number;
    reason: string | null;
    createdAt: string;
  }>;
};
type Me = { activeOrganizationId: string | null };

export function TournamentEntitlementClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const [organizationId, setOrganizationId] = useState('');
  const [summary, setSummary] = useState<Summary>();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planId, setPlanId] = useState('');
  const [extensionDays, setExtensionDays] = useState(30);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const me = await apiRequest<Me>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const base = `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}/entitlement`;
      const [nextSummary, nextPlans] = await Promise.all([
        apiRequest<Summary>(apiUrl, base),
        apiRequest<Plan[]>(apiUrl, `${base}/plans`),
      ]);
      setOrganizationId(me.activeOrganizationId);
      setSummary(nextSummary);
      setPlans(nextPlans.filter((plan) => plan.enabled));
      setPlanId((current) => current || nextSummary.entitlement.plan.id);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Entitlement unavailable.');
    }
  }, [apiUrl, tournamentId]);
  useEffect(() => void load(), [load]);
  const base = `/organizations/${organizationId}/tournaments/${tournamentId}/entitlement`;

  if (!summary)
    return (
      <OrganizerDashboardShell>
        <EmptyState title="Package unavailable" description={error || 'Loading entitlement…'} />
      </OrganizerDashboardShell>
    );
  const entitlement = summary.entitlement;
  if (entitlement.freeMode)
    return (
      <OrganizerDashboardShell>
        <Card
          title="Free during launch"
          description="Every PlaySync feature is free while we launch. Paid packages will come later, and we will tell you well before anything changes."
        >
          <div className="stat-grid">
            <div>
              <small>Plan</small>
              <strong>Free · all features</strong>
            </div>
            <div>
              <small>Started matches</small>
              <strong>{entitlement.usedMatches}</strong>
            </div>
            <div>
              <small>Match limit</small>
              <strong>Unlimited</strong>
            </div>
            <div>
              <small>Live at once</small>
              <strong>Unlimited</strong>
            </div>
          </div>
          <Badge tone="success">
            Live scoring, OBS overlays, branding, sponsors and exports are all included
          </Badge>
        </Card>
      </OrganizerDashboardShell>
    );
  return (
    <OrganizerDashboardShell>
      <Card title="Tournament package" description="Server-enforced usage and validity">
        {error ? <p role="alert">{error}</p> : null}
        <div className="stat-grid">
          <div>
            <small>Plan</small>
            <strong>{entitlement.plan.name}</strong>
          </div>
          <div>
            <small>Started matches</small>
            <strong>{entitlement.usedMatches}</strong>
          </div>
          <div>
            <small>Remaining</small>
            <strong>{entitlement.remainingMatches ?? 'Unlimited'}</strong>
          </div>
          <div>
            <small>Expires</small>
            <strong>{new Date(entitlement.expiresAt).toLocaleString()}</strong>
          </div>
        </div>
        <Badge tone={entitlement.expired ? 'warning' : 'success'}>
          {entitlement.expired ? 'Expired — historical data remains readable' : entitlement.status}
        </Badge>
      </Card>
      <Card
        title="Upgrade preview"
        description="Local tests use FakePaymentProvider and never contact a gateway."
      >
        <label>
          Plan
          <select value={planId} onChange={(event) => setPlanId(event.target.value)}>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} — {plan.maxMatches ?? 'unlimited'} matches / {plan.validityDays} days
              </option>
            ))}
          </select>
        </label>
        <div className="button-row">
          <Button
            variant="outline"
            onClick={() =>
              void apiRequest<{ preview: { remainingMatches: number | null; expiresAt: string } }>(
                apiUrl,
                `${base}/upgrade-preview`,
                { method: 'POST', body: JSON.stringify({ planId }) },
              )
                .then((result) =>
                  setPreview(
                    `Remaining: ${result.preview.remainingMatches ?? 'unlimited'}; expires ${new Date(result.preview.expiresAt).toLocaleString()}`,
                  ),
                )
                .catch((caught: unknown) =>
                  setError(caught instanceof Error ? caught.message : 'Preview failed.'),
                )
            }
          >
            Preview
          </Button>
          <Button
            onClick={() =>
              void apiRequest(apiUrl, `${base}/upgrade`, {
                method: 'POST',
                body: JSON.stringify({ planId, idempotencyKey: crypto.randomUUID() }),
              }).then(load)
            }
          >
            Apply fake upgrade
          </Button>
        </div>
        {preview ? <p role="status">{preview}</p> : null}
      </Card>
      <Card
        title="Extend validity"
        description="Audited local extension through FakePaymentProvider"
      >
        <Input
          label="Additional days"
          type="number"
          min="1"
          value={extensionDays}
          onChange={(event) => setExtensionDays(Number(event.target.value))}
        />
        <Button
          onClick={() =>
            void apiRequest(apiUrl, `${base}/extend`, {
              method: 'POST',
              body: JSON.stringify({
                days: extensionDays,
                idempotencyKey: crypto.randomUUID(),
              }),
            }).then(load)
          }
        >
          Apply extension
        </Button>
      </Card>
      <Card title="Usage ledger" description="Append-only entitlement audit trail">
        <Table
          caption="Tournament entitlement usage"
          columns={[
            { key: 'time', label: 'Time' },
            { key: 'type', label: 'Change' },
            { key: 'usage', label: 'Used after' },
            { key: 'reason', label: 'Reason' },
          ]}
          rows={summary.ledger.map((entry) => ({
            time: new Date(entry.createdAt).toLocaleString(),
            type: entry.type,
            usage: entry.usedMatchesAfter,
            reason: entry.reason ?? '—',
          }))}
        />
      </Card>
    </OrganizerDashboardShell>
  );
}
