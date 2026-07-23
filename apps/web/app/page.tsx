import { Badge, PublicMarketingShell, StatCard } from '@playsync/ui';

export default function MarketingPage() {
  return (
    <PublicMarketingShell>
      <section className="marketing-hero">
        <div className="marketing-hero__copy">
          <Badge tone="brand">BUILT FOR EVERY SPORT</Badge>
          <h1>One match. Every screen. Perfectly in sync.</h1>
          <p>
            Run tournaments, score live, publish public results, and power broadcast graphics from
            one dependable platform.
          </p>
          <p lang="bn" className="marketing-hero__bangla">
            টুর্নামেন্ট পরিচালনা, লাইভ স্কোর এবং সম্প্রচার—সবকিছু একই ছন্দে।
          </p>
          <div className="marketing-hero__actions">
            <a className="ps-button ps-button--primary ps-button--lg" href="/dashboard">
              Explore organizer shell
            </a>
            <a className="ps-button ps-button--outline ps-button--lg" href="/design-system">
              View design system
            </a>
          </div>
        </div>
        <div className="marketing-scoreboard" aria-label="Example live cricket score">
          <div className="marketing-scoreboard__top">
            <div>
              <Badge tone="live">LIVE</Badge>
              <p>Dhaka Community T10 · Match 8</p>
            </div>
            <span>8.4 ov</span>
          </div>
          <div className="marketing-scoreboard__score">
            <div>
              <span>TH</span>
              <strong>Thunder XI</strong>
            </div>
            <b>96/3</b>
          </div>
          <div className="marketing-scoreboard__strip">
            <span>0</span>
            <span>1</span>
            <span>4</span>
            <span>1</span>
            <span>W</span>
            <span>6</span>
          </div>
          <p>Thunder XI need 25 runs from 8 balls</p>
        </div>
      </section>

      <section className="marketing-stats" id="platform" aria-label="Platform preview statistics">
        <StatCard label="Tournament formats" value="Flexible" change="One match or a full season" />
        <StatCard label="Scoring surfaces" value="3 apps" change="Organizer, scorer, and OBS" />
        <StatCard label="Launch languages" value="বাংলা + EN" change="Designed for both scripts" />
      </section>

      <section className="marketing-feature" id="sports">
        <div>
          <Badge tone="brand">SPORT-READY CORE</Badge>
          <h2>Cricket and football first. Any sport next.</h2>
        </div>
        <p>
          PlaySync separates tournament operations from sport-specific rules, so future modules can
          join the platform without rebuilding its foundation.
        </p>
      </section>

      <section className="marketing-feature marketing-feature--dark" id="broadcast">
        <div>
          <Badge tone="live">OBS BROWSER SOURCE</Badge>
          <h2>From scoring action to broadcast graphic, instantly.</h2>
        </div>
        <p>
          The overlay surface stays transparent and focused on the graphic—ready for local OBS
          testing on port 3002.
        </p>
      </section>
    </PublicMarketingShell>
  );
}
