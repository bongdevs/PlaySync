'use client';

import {
  AlertDialog,
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  Card,
  Checkbox,
  ConfirmAction,
  DateTimeControls,
  Drawer,
  Dropdown,
  DropdownItem,
  EmptyState,
  ErrorState,
  FileUpload,
  Input,
  Modal,
  Pagination,
  Radio,
  SearchInput,
  Select,
  Skeleton,
  StatCard,
  Switch,
  Table,
  Tabs,
  Textarea,
  ToastExample,
} from '@playsync/ui';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

const colors = [
  ['Brand', '#0EA5A5'],
  ['Action', '#0A8484'],
  ['Secondary', '#6D5DFB'],
  ['Accent', '#FF6F61'],
  ['Live', '#E01640'],
  ['Success', '#22B07D'],
  ['Warning', '#F2A93C'],
  ['Danger', '#E5484D'],
];

export function DesignSystemPreview() {
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [alert, setAlert] = useState(false);
  const [page, setPage] = useState(2);
  const [dark, setDark] = useState(false);

  return (
    <main className="ds-page" data-theme={dark ? 'dark' : 'light'}>
      <header className="ds-header">
        <div>
          <Badge tone="brand">MILESTONE 2</Badge>
          <h1>PlaySync design system</h1>
          <p>
            Universal Court tokens, accessible controls, component states, and shell foundations.
          </p>
        </div>
        <div className="ds-header__actions">
          <Switch label="Dark preview" checked={dark} onCheckedChange={setDark} />
          <Link className="ps-button ps-button--outline ps-button--md" href="/">
            Back to product
          </Link>
        </div>
      </header>

      <div className="ds-content">
        <Breadcrumb items={[{ label: 'PlaySync', href: '/' }, { label: 'Design system' }]} />

        <PreviewSection
          number="01"
          title="Brand and tokens"
          description="Universal Court is the single product direction."
        >
          <div className="token-grid">
            {colors.map(([name, value]) => (
              <div className="token-swatch" key={name}>
                <span style={{ background: value }} />
                <strong>{name}</strong>
                <code>{value}</code>
              </div>
            ))}
          </div>
          <div className="type-sample">
            <div>
              <span>Display</span>
              <strong>Every match in sync.</strong>
            </div>
            <div>
              <span>Body</span>
              <strong>Clear match operations on every screen.</strong>
            </div>
          </div>
        </PreviewSection>

        <PreviewSection
          number="02"
          title="Actions and status"
          description="Normal, focus, loading, and disabled states."
        >
          <div className="component-row">
            <Button>Primary action</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <ToastExample />
          </div>
          <div className="component-row">
            <Badge tone="brand">Brand</Badge>
            <Badge tone="success">Completed</Badge>
            <Badge tone="warning">Pending</Badge>
            <Badge tone="danger">Failed</Badge>
            <Badge tone="live">LIVE</Badge>
            <Avatar name="Nadia Rahman" />
            <Dropdown label={<Button variant="outline">Open menu</Button>}>
              <DropdownItem>View tournament</DropdownItem>
              <DropdownItem>Duplicate</DropdownItem>
            </Dropdown>
          </div>
        </PreviewSection>

        <PreviewSection
          number="03"
          title="Form controls"
          description="Labels, hints, errors, and native mobile input behavior."
        >
          <div className="form-grid">
            <Input
              label="Tournament name"
              placeholder="Dhaka Community T10"
              hint="Shown on public pages."
            />
            <SearchInput placeholder="Search teams or players" />
            <Select
              label="Sport"
              options={[
                { label: 'Cricket', value: 'cricket' },
                { label: 'Football', value: 'football' },
              ]}
            />
            <Input
              label="Organizer email"
              type="email"
              defaultValue="invalid-address"
              error="Enter a valid email address."
            />
            <Textarea label="Description" placeholder="Add tournament details" />
            <DateTimeControls />
          </div>
          <div className="component-row">
            <Checkbox
              label="Publish tournament"
              description="Make the page publicly visible."
              defaultChecked
            />
            <Radio label="Cricket" name="sport-preview" defaultChecked />
            <Radio label="Football" name="sport-preview" />
            <Switch label="Realtime updates" defaultChecked />
          </div>
          <FileUpload accept="image/png,image/jpeg,application/pdf" />
        </PreviewSection>

        <PreviewSection
          number="04"
          title="Layers and confirmation"
          description="Native modal semantics, escape close, and explicit destructive intent."
        >
          <div className="component-row">
            <Button onClick={() => setModal(true)}>Open modal</Button>
            <Button variant="outline" onClick={() => setDrawer(true)}>
              Open drawer
            </Button>
            <Button variant="outline" onClick={() => setAlert(true)}>
              Open alert
            </Button>
            <ConfirmAction
              triggerLabel="Delete preview"
              title="Delete preview?"
              description="This demonstrates a destructive confirmation pattern."
            />
          </div>
          <Modal
            open={modal}
            onOpenChange={setModal}
            title="Create tournament"
            description="A keyboard-accessible modal shell."
            footer={
              <>
                <Button variant="ghost" onClick={() => setModal(false)}>
                  Cancel
                </Button>
                <Button onClick={() => setModal(false)}>Continue</Button>
              </>
            }
          >
            <Input label="Tournament name" placeholder="Community Cup" />
          </Modal>
          <Drawer
            open={drawer}
            onOpenChange={setDrawer}
            title="Filters"
            description="Narrow the local preview."
            footer={<Button onClick={() => setDrawer(false)}>Apply filters</Button>}
          >
            <div className="stack">
              <Checkbox label="Cricket" defaultChecked />
              <Checkbox label="Football" />
            </div>
          </Drawer>
          <AlertDialog
            open={alert}
            onOpenChange={setAlert}
            title="End scoring session?"
            description="Unsynchronized local actions should be reviewed before ending."
            footer={
              <>
                <Button variant="ghost" onClick={() => setAlert(false)}>
                  Keep scoring
                </Button>
                <Button variant="danger" onClick={() => setAlert(false)}>
                  End session
                </Button>
              </>
            }
          >
            <Badge tone="warning">2 actions waiting to sync</Badge>
          </AlertDialog>
        </PreviewSection>

        <PreviewSection
          number="05"
          title="Data and navigation"
          description="Responsive overflow, keyboard tabs, and clear pagination state."
        >
          <Tabs
            items={[
              {
                value: 'matches',
                label: 'Matches',
                content: (
                  <Table
                    caption="Design system match examples"
                    columns={[
                      { key: 'match', label: 'Match' },
                      { key: 'sport', label: 'Sport' },
                      { key: 'state', label: 'State' },
                    ]}
                    rows={[
                      {
                        match: 'Thunder vs Kings',
                        sport: 'Cricket',
                        state: <Badge tone="live">Live</Badge>,
                      },
                      {
                        match: 'Falcons vs Warriors',
                        sport: 'Football',
                        state: <Badge>Scheduled</Badge>,
                      },
                    ]}
                  />
                ),
              },
              {
                value: 'teams',
                label: 'Teams',
                content: (
                  <EmptyState
                    title="No teams yet"
                    description="Teams will appear here after they are added."
                    action={<Button>Add first team</Button>}
                  />
                ),
              },
            ]}
          />
          <Pagination page={page} totalPages={4} onPageChange={setPage} />
        </PreviewSection>

        <PreviewSection
          number="06"
          title="System states"
          description="Reusable loading, empty, error, and metric examples."
        >
          <div className="state-grid">
            <Card title="Loading" description="Content is being prepared.">
              <Skeleton lines={5} />
            </Card>
            <Card title="Empty" description="A calm first-use state.">
              <EmptyState
                title="No fixtures"
                description="Create a fixture to start the schedule."
              />
            </Card>
            <Card title="Error" description="A recoverable failure.">
              <ErrorState
                description="The preview could not load its local data."
                onRetry={() => undefined}
              />
            </Card>
          </div>
          <div className="stat-grid">
            <StatCard label="Active tournaments" value="06" change="+2 this month" />
            <StatCard label="Live matches" value="03" tone="live" />
            <StatCard label="Registered teams" value="42" />
          </div>
        </PreviewSection>
      </div>
    </main>
  );
}

function PreviewSection({
  number,
  title,
  description,
  children,
}: Readonly<{ number: string; title: string; description: string; children: ReactNode }>) {
  return (
    <section className="ds-section">
      <div className="ds-section__heading">
        <span>{number}</span>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
