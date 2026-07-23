import { Badge, ObsOverlayShell } from '@playsync/ui';

export default function OverlayPreviewPage() {
  return (
    <ObsOverlayShell>
      <section className="obs-scorebar" aria-label="OBS cricket scorebar preview">
        <div className="obs-scorebar__brand" aria-hidden="true">
          PS
        </div>
        <div className="obs-scorebar__team">
          <Badge tone="live">LIVE</Badge>
          <strong>THUNDER XI</strong>
          <small>Dhaka Community T10</small>
        </div>
        <div className="obs-scorebar__score">
          <strong>96/3</strong>
          <span>8.4 OV</span>
        </div>
        <div className="obs-scorebar__meta">
          <strong>Need 25 from 8</strong>
          <span>Target 121</span>
        </div>
      </section>
    </ObsOverlayShell>
  );
}
