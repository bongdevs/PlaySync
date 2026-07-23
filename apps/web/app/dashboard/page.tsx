import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  OrganizerDashboardShell,
  StatCard,
  Table,
} from '@playsync/ui';

const rows = [
  {
    match: 'Thunder XI vs Kings',
    tournament: 'Dhaka Community T10',
    sport: <Badge tone="brand">Cricket</Badge>,
    status: <Badge tone="live">Live</Badge>,
  },
  {
    match: 'Falcons vs Warriors',
    tournament: 'City Champions Cup',
    sport: <Badge>Football</Badge>,
    status: <Badge tone="warning">6:30 PM</Badge>,
  },
  {
    match: 'Strikers vs Riders',
    tournament: 'Dhaka Community T10',
    sport: <Badge tone="brand">Cricket</Badge>,
    status: <Badge>Scheduled</Badge>,
  },
];

export default function DashboardPreviewPage() {
  return (
    <OrganizerDashboardShell>
      <Breadcrumb items={[{ label: 'Workspace', href: '/dashboard' }, { label: 'Overview' }]} />
      <div className="dashboard-intro">
        <div>
          <h2>Good afternoon, Nadia</h2>
          <p>Here is what is happening across your local tournament workspace.</p>
        </div>
        <Button>Create tournament</Button>
      </div>
      <div className="stat-grid">
        <StatCard label="Active tournaments" value="06" change="+2 this month" />
        <StatCard label="Live matches" value="03" change="Across two sports" tone="live" />
        <StatCard label="Registered teams" value="42" change="+8 this month" />
        <StatCard label="Total viewers" value="18.4K" change="+12.8% this week" />
      </div>
      <Card title="Matches" description="A shell preview with representative local-only content.">
        <Table
          caption="Upcoming and live match preview"
          columns={[
            { key: 'match', label: 'Match' },
            { key: 'tournament', label: 'Tournament' },
            { key: 'sport', label: 'Sport' },
            { key: 'status', label: 'Status' },
          ]}
          rows={rows}
        />
      </Card>
    </OrganizerDashboardShell>
  );
}
