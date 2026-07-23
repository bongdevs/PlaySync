import { Badge, Card, StatCard, SuperAdminShell, Table } from '@playsync/ui';

export default function AdminPreviewPage() {
  return (
    <SuperAdminShell>
      <div className="stat-grid">
        <StatCard label="Organizations" value="128" change="Local preview data" />
        <StatCard label="Active tournaments" value="47" />
        <StatCard label="Matches today" value="23" tone="live" />
        <StatCard label="System state" value="Healthy" tone="success" />
      </div>
      <Card
        title="Platform services"
        description="Representative shell states; no admin API exists."
      >
        <Table
          caption="Platform service status"
          columns={[
            { key: 'service', label: 'Service' },
            { key: 'role', label: 'Role' },
            { key: 'status', label: 'Status' },
          ]}
          rows={[
            {
              service: 'NestJS API',
              role: 'Application API',
              status: <Badge tone="success">Ready</Badge>,
            },
            {
              service: 'PostgreSQL',
              role: 'Primary data store',
              status: <Badge>Not queried</Badge>,
            },
            { service: 'Valkey', role: 'Queues and realtime', status: <Badge>Not queried</Badge> },
          ]}
        />
      </Card>
    </SuperAdminShell>
  );
}
