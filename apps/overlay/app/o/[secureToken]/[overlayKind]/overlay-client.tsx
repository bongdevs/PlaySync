'use client';

import {
  AnimationDeduplicator,
  type OverlayKind,
  type OverlayRealtimeEvent,
  type OverlaySnapshot,
} from '@playsync/overlay-sdk';
import { io, type Socket } from 'socket.io-client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { burstFor, type BurstInfo } from './cricket-graphics';
import { CricketStage } from './cricket-stage';
import { footballBurstFor, footballCue, type FootballBurst } from './football-graphics';
import { FootballStage } from './football-stage';

type Status = 'connecting' | 'live' | 'disconnected' | 'unavailable';

export function OverlayClient({
  apiUrl,
  secureToken,
  overlayKind,
}: {
  apiUrl: string;
  secureToken: string;
  overlayKind: OverlayKind;
}) {
  const [snapshot, setSnapshot] = useState<OverlaySnapshot>();
  const [status, setStatus] = useState<Status>('connecting');
  const dedupe = useMemo(() => new AnimationDeduplicator(), []);
  const socketRef = useRef<Socket | null>(null);
  const snapshotRef = useRef<OverlaySnapshot | undefined>(undefined);
  const [burst, setBurst] = useState<BurstInfo | null>(null);
  const [fbBurst, setFbBurst] = useState<FootballBurst | null>(null);
  snapshotRef.current = snapshot;

  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => setBurst(null), burst.label === 'RESULT' ? 6_000 : 4_200);
    return () => window.clearTimeout(timer);
  }, [burst]);
  useEffect(() => {
    if (!fbBurst) return;
    const long = ['GOAL', 'PENALTY', 'OWN_GOAL', 'FT'].includes(fbBurst.label);
    const timer = window.setTimeout(() => setFbBurst(null), long ? 6_000 : 4_200);
    return () => window.clearTimeout(timer);
  }, [fbBurst]);
  const preview =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('preview');

  useEffect(() => {
    let active = true;
    const snapshotUrl = `${apiUrl}/overlays/${encodeURIComponent(secureToken)}/snapshot`;
    const recover = async () => {
      try {
        const response = await fetch(snapshotUrl, {
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw new Error('unavailable');
        const body = (await response.json()) as OverlaySnapshot;
        if (!active) return;
        dedupe.recover(body.sequence);
        setSnapshot(body);
        setStatus('live');
      } catch {
        if (active) setStatus('unavailable');
      }
    };
    void recover();
    const socket = io(`${apiUrl}/matches`, {
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5_000,
      timeout: 5_000,
    });
    socketRef.current = socket;
    socket.on('connect', () => {
      const key = 'playsync-overlay-client';
      let clientNonce = sessionStorage.getItem(key);
      if (!clientNonce) {
        clientNonce = crypto.randomUUID();
        sessionStorage.setItem(key, clientNonce);
      }
      socket.emit(
        'overlay.subscribe',
        { token: secureToken, clientNonce, preview },
        (reply: { ok: boolean }) => {
          if (!reply.ok) setStatus('unavailable');
          else void recover();
        },
      );
    });
    const celebrated = new Set<string>();
    socket.on('overlay.update', (update: OverlayRealtimeEvent) => {
      const fresh = dedupe.accept(update.eventId, update.sequence);
      // A snapshot poll can land between the ball being saved and this event arriving, which
      // makes the deduplicator think it is old. Celebrate by event id so a FOUR is never lost.
      const before = snapshotRef.current;
      if (!celebrated.has(update.eventId) && before) {
        celebrated.add(update.eventId);
        if (before.score.football) {
          const next = footballBurstFor(update, before, Date.now());
          if (next) setFbBurst(next);
        } else {
          const next = burstFor(update, before);
          if (next) setBurst(next);
        }
      }
      if (!fresh) return;
      void recover();
    });
    // The operator pressed FOUR / SIX / WICKET in the control room.
    socket.on('overlay.cue', (cue: { cueId: string; eventType: string }) => {
      const before = snapshotRef.current;
      if (!before) return;
      if (before.score.football) {
        const cued = footballCue(cue.cueId, cue.eventType, before);
        if (cued) setFbBurst(cued);
        return;
      }
      const next = burstFor(
        { eventId: cue.cueId, sequence: before.sequence, eventType: cue.eventType, payload: {} },
        before,
      );
      if (next) setBurst({ ...next, manual: true });
    });
    // The organizer changed the overlay settings (graphic on air, theme, sponsors…).
    socket.on('overlay.config', () => void recover());
    socket.on('overlay.revoked', () => setStatus('unavailable'));
    socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') setStatus('disconnected');
    });
    const heartbeat = setInterval(
      () => socket.connected && socket.emit('overlay.heartbeat'),
      15_000,
    );
    const snapshotFallback = setInterval(() => void recover(), 15_000);
    return () => {
      active = false;
      clearInterval(heartbeat);
      clearInterval(snapshotFallback);
      socket.disconnect();
    };
  }, [apiUrl, dedupe, preview, secureToken]);

  useEffect(() => {
    const listener = (message: MessageEvent<{ type?: string; eventType?: string }>) => {
      if (message.data?.type !== 'playsync.overlay.preview') return;
      const previewEvent = {
        eventId: crypto.randomUUID(),
        sequence: (snapshot?.sequence ?? 0) + 1,
        eventType: message.data.eventType ?? 'SIX',
        payload: {},
      };
      const current = snapshotRef.current;
      if (current?.score.football) {
        const cued = footballCue(previewEvent.eventId, previewEvent.eventType, current);
        if (cued) setFbBurst(cued);
        return;
      }
      const next = burstFor(previewEvent, current);
      if (next) setBurst(next);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [snapshot?.sequence]);

  if (!snapshot) {
    return preview && status !== 'connecting' ? (
      <div className="connection-state">Overlay unavailable</div>
    ) : null;
  }
  if (snapshot.score.football) {
    return (
      <FootballStage
        snapshot={snapshot}
        kind={overlayKind}
        burst={fbBurst}
        reconnecting={preview && status !== 'live'}
      />
    );
  }
  return (
    <CricketStage
      snapshot={snapshot}
      kind={overlayKind}
      burst={burst}
      reconnecting={preview && status !== 'live'}
    />
  );
}
