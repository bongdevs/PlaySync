import { Badge, Card, PublicTournamentShell, StatCard } from '@playsync/ui';

export default function PublicTournamentPreviewPage() {
  return (
    <PublicTournamentShell tournament="Dhaka Community T10">
      <section className="tournament-hero">
        <div>
          <Badge tone="live">MATCH 8 · LIVE</Badge>
          <p>Mirpur Community Ground</p>
          <h1>
            Thunder XI <span>vs</span> Kings Club
          </h1>
        </div>
        <div className="tournament-score">
          <strong>96/3</strong>
          <span>8.4 overs</span>
          <p>Thunder XI need 25 runs from 8 balls</p>
        </div>
      </section>
      <section className="tournament-content" id="matches">
        <div className="stat-grid">
          <StatCard label="Current run rate" value="11.08" />
          <StatCard label="Target" value="121" />
          <StatCard label="Required rate" value="18.75" tone="warning" />
        </div>
        <Card title="This over" description="Latest delivery sequence">
          <div className="ball-strip" aria-label="This over: dot, one, four, one, wicket, six">
            <span>0</span>
            <span>1</span>
            <span className="is-four">4</span>
            <span>1</span>
            <span className="is-wicket">W</span>
            <span className="is-six">6</span>
          </div>
        </Card>
      </section>
    </PublicTournamentShell>
  );
}
