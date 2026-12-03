'use client';

import type { OverlayKind, OverlaySnapshot } from '@playsync/overlay-sdk';
import { useEffect, useState } from 'react';
import { CricketGraphic, EventBurst, Scorebar, slotOf, type BurstInfo } from './cricket-graphics';

/** Keeps the last graphic mounted briefly so it can animate out. */
function usePresence<T>(value: T | null, ms = 450) {
  const [shown, setShown] = useState<T | null>(value);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (value === shown) {
      setLeaving(false);
      return;
    }
    if (shown === null) {
      setShown(value);
      return;
    }
    setLeaving(true);
    const timer = window.setTimeout(() => {
      setShown(value);
      setLeaving(false);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [value, shown, ms]);
  return { shown, leaving };
}

export function CricketStage({
  snapshot,
  kind,
  burst,
  reconnecting,
}: {
  snapshot: OverlaySnapshot;
  kind: OverlayKind;
  burst: BurstInfo | null;
  reconnecting: boolean;
}) {
  const config = snapshot.configuration;
  const broadcast = kind === 'broadcast';
  const active = broadcast ? config.activeGraphic : null;
  const { shown, leaving } = usePresence(active);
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
      className={`bx-stage bx-stage--${config.position} bx-stage--${config.horizontal}${showBar || kind === 'scorebar' ? ' has-bar' : ''}`}
      data-theme={config.theme}
      style={style}
    >
      {reconnecting ? <div className="connection-state">Reconnecting…</div> : null}

      {broadcast ? (
        <>
          <div className={`bx-slot bx-slot--bar${showBar ? '' : ' is-hidden'}`}>
            <Scorebar snap={snapshot} />
          </div>
          {shown ? (
            <div
              className={`bx-slot bx-slot--${slotOf(shown)}${leaving ? ' is-leaving' : ''}`}
              key={shown}
            >
              <CricketGraphic kind={shown} snap={snapshot} />
            </div>
          ) : null}
        </>
      ) : kind === 'event-animation' ? null : (
        <div className={`bx-slot bx-slot--${slotOf(kind)}`}>
          <CricketGraphic kind={kind} snap={snapshot} />
        </div>
      )}

      {showBurst && burst ? (
        <div className="bx-slot bx-slot--burst" key={burst.id}>
          <EventBurst snap={snapshot} burst={burst} />
        </div>
      ) : null}
    </main>
  );
}
