'use client';

import { Badge, Button, Card, ScorerShell } from '@playsync/ui';
import { useState } from 'react';

const actions = [
  { label: '0', tone: 'neutral' },
  { label: '1', tone: 'neutral' },
  { label: '2', tone: 'neutral' },
  { label: '3', tone: 'neutral' },
  { label: 'FOUR', tone: 'four' },
  { label: 'SIX', tone: 'six' },
  { label: 'WIDE', tone: 'extra' },
  { label: 'NO BALL', tone: 'extra' },
  { label: 'WICKET', tone: 'wicket' },
];

export default function ScorerPreviewPage() {
  const [lastAction, setLastAction] = useState('No local preview action yet');

  return (
    <ScorerShell matchLabel="Thunder XI vs Kings Club">
      <section className="scorer-score-card" aria-label="Current score">
        <div>
          <span>THUNDER XI</span>
          <strong>96/3</strong>
          <small>Target 121</small>
        </div>
        <div>
          <span>OVER</span>
          <strong>8.4</strong>
          <small>CRR 11.08</small>
        </div>
      </section>

      <section className="scorer-context">
        <div>
          <span>Striker</span>
          <strong>R. Hasan · 42 (21)</strong>
        </div>
        <div>
          <span>Bowler</span>
          <strong>M. Karim · 2/18</strong>
        </div>
      </section>

      <Card
        title="Record delivery"
        description="Touch targets are at least 56px on this scoring surface."
      >
        <div className="scorer-action-grid">
          {actions.map((action) => (
            <button
              className={`scorer-action scorer-action--${action.tone}`}
              key={action.label}
              type="button"
              onClick={() => setLastAction(`${action.label} selected in local shell preview`)}
            >
              {action.label}
            </button>
          ))}
        </div>
      </Card>

      <div className="scorer-footer-actions">
        <p aria-live="polite">{lastAction}</p>
        <Button variant="outline" onClick={() => setLastAction('Last preview action cleared')}>
          Undo preview
        </Button>
        <Badge tone="warning">Offline queue ready for a future milestone</Badge>
      </div>
    </ScorerShell>
  );
}
