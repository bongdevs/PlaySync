'use client';

import type { OverlayKind, OverlaySnapshot } from '@playsync/overlay-sdk';
import { useEffect, useState } from 'react';
import { slotOf } from './cricket-graphics';
import { usePresence } from './cricket-stage';
import {
  FootballBurstView,
  FootballGraphic,
  FootballScorebar,
  type FootballBurst,
} from './football-graphics';

/** Football puts team stats full-frame; everything else sits where cricket's does. */
const fbSlot = (kind: Parameters<typeof slotOf>[0]) =>
  kind === 'partnership' || kind === 'chase' ? 'center' : slotOf(kind);

const SCORING = new Set(['GOAL', 'PENALTY', 'OWN_GOAL']);

/** Keep the scorer tab under the bug a while after the goal caption has gone. */
function useGoalTab(burst: FootballBurst | null) {
  const [tab, setTab] = useState<FootballBurst | null>(null);
  useEffect(() => {
    if (!burst || !SCORING.has(burst.label)) return;
    setTab(burst);
    const timer = window.setTimeout(() => setTab(null), 20_000);
    return () => window.clearTimeout(timer);
  }, [burst]);
  return tab;
}

/** Re-render every second so the match clock ticks between snapshots. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

export function FootballStage({
  snapshot,
  kind,
  burst,
  reconnecting,
}: {
  snapshot: OverlaySnapshot;
  kind: OverlayKind;
  burst: FootballBurst | null;
  reconnecting: boolean;
}) {
  const config = snapshot.configuration;
  const broadcast = kind === 'broadcast';
  const active = broadcast ? config.activeGraphic : null;
  const { shown, leaving } = usePresence(active);
  const now = useNow(Boolean(snapshot.score.football?.clockRunning));
  const style = {
    '--overlay-scale': config.scale,
    '--overlay-font-scale': config.fontScale,
    '--safe-x': `${config.safeAreaX}vw`,
    '--safe-y': `${config.safeAreaY}vh`,
    '--bx-accent': config.accentColor,
  } as React.CSSProperties;

  const centerUp = broadcast && shown !== null && fbSlot(shown) === 'center' && !leaving;
  const showBar = broadcast && config.showScorebar && !centerUp;
  const showBurst =
    burst !== null &&
    (kind === 'event-animation' || (broadcast && (config.autoEvents || burst.manual === true)));
  const goalTab = useGoalTab(showBurst ? burst : null);
  // Football carries a small scorebug in a top corner; left only when the studio asks for it.
  const bugSide = config.horizontal === 'left' ? 'left' : 'right';
  const period = burst?.label === 'HT' || burst?.label === 'FT';

  return (
    <main
      className={`bx-stage fx-stage fs-stage fs-stage--bug-${bugSide}`}
      data-theme={config.theme}
      style={style}
    >
      {reconnecting ? <div className="connection-state">Reconnecting…</div> : null}

      {broadcast ? (
        <>
          <div className={`fs-slot-bug${showBar ? '' : ' is-hidden'}`}>
            <FootballScorebar snap={snapshot} now={now} flash={goalTab} />
          </div>
          {shown ? (
            <div
              className={`bx-slot bx-slot--${fbSlot(shown)}${leaving ? ' is-leaving' : ''}`}
              key={shown}
            >
              <FootballGraphic kind={shown} snap={snapshot} now={now} />
            </div>
          ) : null}
        </>
      ) : kind === 'event-animation' ? null : kind === 'scorebar' ? (
        <div className="fs-slot-bug">
          <FootballScorebar snap={snapshot} now={now} flash={showBurst ? burst : goalTab} />
        </div>
      ) : (
        <div className={`bx-slot bx-slot--${fbSlot(kind)}`}>
          <FootballGraphic kind={kind} snap={snapshot} now={now} />
        </div>
      )}

      {showBurst && burst ? (
        <div
          className={`fs-slot-event fs-slot-event--${period ? 'center' : 'side'}`}
          key={burst.id}
        >
          <FootballBurstView snap={snapshot} burst={burst} />
        </div>
      ) : null}
    </main>
  );
}
