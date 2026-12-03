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

  const centerUp = broadcast && shown !== null && slotOf(shown) === 'center' && !leaving;
  const showBar = broadcast && config.showScorebar && !centerUp;
  const showBurst =
    burst !== null &&
    (kind === 'event-animation' || (broadcast && (config.autoEvents || burst.manual === true)));

  return (
    <main
      className={`bx-stage fx-stage bx-stage--${config.position} bx-stage--${config.horizontal}${showBar || kind === 'scorebar' ? ' has-bar' : ''}`}
      data-theme={config.theme}
      style={style}
    >
      {reconnecting ? <div className="connection-state">Reconnecting…</div> : null}

      {broadcast ? (
        <>
          <div className={`bx-slot bx-slot--bar${showBar ? '' : ' is-hidden'}`}>
            <FootballScorebar snap={snapshot} now={now} />
          </div>
          {shown ? (
            <div
              className={`bx-slot bx-slot--${slotOf(shown)}${leaving ? ' is-leaving' : ''}`}
              key={shown}
            >
              <FootballGraphic kind={shown} snap={snapshot} now={now} />
            </div>
          ) : null}
        </>
      ) : kind === 'event-animation' ? null : (
        <div className={`bx-slot bx-slot--${kind === 'scorebar' ? 'bar' : slotOf(kind)}`}>
          <FootballGraphic kind={kind} snap={snapshot} now={now} />
        </div>
      )}

      {showBurst && burst ? (
        <div className="bx-slot bx-slot--burst" key={burst.id}>
          <FootballBurstView snap={snapshot} burst={burst} />
        </div>
      ) : null}
    </main>
  );
}
