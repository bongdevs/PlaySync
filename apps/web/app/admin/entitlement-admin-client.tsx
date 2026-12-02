'use client';

import { Badge, Button, Card, EmptyState, Input, SuperAdminShell, Table } from '@playsync/ui';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api-client';

type Plan = {
  id: string;
  code: string;
  name: string;
  maxMatches: number | null;
  validityDays: number;
  enabled: boolean;
  version: number;
  entitlements: Record<string, boolean | number | null>;
};
type Feature = {
  key: string;
  name: string;
  description: string;
  valueType: string;
  enabled: boolean;
};

export function EntitlementAdminClient({
  apiUrl,
  embedded = false,
}: {
  apiUrl: string;
  embedded?: boolean;
}) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try {
      const [nextPlans, nextFeatures] = await Promise.all([
        apiRequest<Plan[]>(apiUrl, '/admin/entitlements/plans'),
        apiRequest<Feature[]>(apiUrl, '/admin/entitlements/features'),
      ]);
      setPlans(nextPlans);
      setFeatures(nextFeatures);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Plan catalog unavailable.');
    }
  }, [apiUrl]);
  useEffect(() => void load(), [load]);

  const savePlan = async (plan: Plan) => {
    try {
      await apiRequest(apiUrl, `/admin/entitlements/plans/${plan.id}`, {
        method: 'PATCH',
        headers: { 'x-confirm-action': 'CONFIRM' },
        body: JSON.stringify({
          name: plan.name,
          maxMatches: plan.maxMatches,
          validityDays: plan.validityDays,
          enabled: plan.enabled,
          entitlements: plan.entitlements,
        }),
      });
      setMessage(`${plan.name} saved.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Plan could not be saved.');
    }
  };

  const content = (
    <>
      <Card
        title="Package plans"
        description="Editable server-side definitions. Existing tournament grants retain their assigned snapshot."
      >
        {error ? <EmptyState title="Package catalog unavailable" description={error} /> : null}
        {message ? <p role="status">{message}</p> : null}
        <div className="entitlement-plan-grid">
          {plans.map((plan, index) => (
            <section className="entitlement-plan-editor" key={plan.id}>
              <div className="section-heading">
                <div>
                  <Badge>{plan.code}</Badge>
                  <h3>{plan.name}</h3>
                </div>
                <Badge tone={plan.enabled ? 'success' : 'warning'}>
                  {plan.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              <Input
                label="Plan name"
                value={plan.name}
                onChange={(event) =>
                  setPlans((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, name: event.target.value } : item,
                    ),
                  )
                }
              />
              <Input
                label="Maximum started matches (blank means unlimited)"
                type="number"
                min="1"
                value={plan.maxMatches ?? ''}
                onChange={(event) =>
                  setPlans((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index
                        ? {
                            ...item,
                            maxMatches: event.target.value ? Number(event.target.value) : null,
                            entitlements: {
                              ...item.entitlements,
                              max_matches: event.target.value ? Number(event.target.value) : null,
                            },
                          }
                        : item,
                    ),
                  )
                }
              />
              <Input
                label="Validity days"
                type="number"
                min="1"
                value={plan.validityDays}
                onChange={(event) =>
                  setPlans((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index
                        ? {
                            ...item,
                            validityDays: Number(event.target.value),
                            entitlements: {
                              ...item.entitlements,
                              validity_days: Number(event.target.value),
                            },
                          }
                        : item,
                    ),
                  )
                }
              />
              <label>
                <input
                  type="checkbox"
                  checked={plan.enabled}
                  onChange={(event) =>
                    setPlans((items) =>
                      items.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, enabled: event.target.checked } : item,
                      ),
                    )
                  }
                />{' '}
                Available for new upgrades
              </label>
              <Button onClick={() => void savePlan(plan)}>Save plan</Button>
            </section>
          ))}
        </div>
      </Card>
      <Card title="Feature catalog" description="Feature metadata and platform availability">
        <Table
          caption="Entitlement feature definitions"
          columns={[
            { key: 'feature', label: 'Feature' },
            { key: 'type', label: 'Type' },
            { key: 'status', label: 'Status' },
            { key: 'action', label: 'Action' },
          ]}
          rows={features.map((feature) => ({
            feature: (
              <span>
                <strong>{feature.name}</strong>
                <br />
                <small>{feature.key}</small>
              </span>
            ),
            type: feature.valueType,
            status: feature.enabled ? 'Enabled' : 'Disabled',
            action: (
              <Button
                variant="outline"
                onClick={() =>
                  void apiRequest(apiUrl, `/admin/entitlements/features/${feature.key}`, {
                    method: 'PATCH',
                    headers: { 'x-confirm-action': 'CONFIRM' },
                    body: JSON.stringify({ enabled: !feature.enabled }),
                  }).then(load)
                }
              >
                {feature.enabled ? 'Disable' : 'Enable'}
              </Button>
            ),
          }))}
        />
      </Card>
    </>
  );
  return embedded ? content : <SuperAdminShell>{content}</SuperAdminShell>;
}
