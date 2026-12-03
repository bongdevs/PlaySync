'use client';

import { OrganizerDashboardShell } from '@playsync/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api-client';
import {
  PlayerAvatar,
  type PlayerSport,
  SportIcon,
  playerPhotoUrl,
  playerRoles,
  roleLabel,
} from '../../public-site';

type MyProfile = {
  id: string;
  code: string;
  displayName: string;
  nameBn: string | null;
  city: string | null;
  country: string | null;
  birthYear: number | null;
  bio: string | null;
  primaryRole: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  preferredFoot: string | null;
  preferredNumber: number | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
  contactEmail: string | null;
  facebookUrl: string | null;
  sport: PlayerSport;
  photoVersion: number | null;
  linkedTeams: number;
};

const sports: PlayerSport[] = ['cricket', 'football'];
const sportName = { cricket: 'Cricket', football: 'Football' } as const;

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
};
const numberOrNull = (form: FormData, key: string) => {
  const value = text(form, key);
  return value ? Number(value) : null;
};

function ProfileForm({
  sport,
  profile,
  defaultName,
  busy,
  onSubmit,
  onCancel,
}: {
  sport: PlayerSport;
  profile: MyProfile | undefined;
  defaultName: string;
  busy: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSubmit({
      displayName: text(form, 'displayName'),
      nameBn: text(form, 'nameBn'),
      city: text(form, 'city'),
      country: text(form, 'country') || null,
      birthYear: numberOrNull(form, 'birthYear'),
      primaryRole: text(form, 'primaryRole') || null,
      preferredNumber: numberOrNull(form, 'preferredNumber'),
      bio: text(form, 'bio'),
      contactPhone: text(form, 'contactPhone'),
      contactWhatsapp: text(form, 'contactWhatsapp'),
      contactEmail: text(form, 'contactEmail'),
      facebookUrl: text(form, 'facebookUrl'),
      ...(sport === 'cricket'
        ? {
            battingStyle: text(form, 'battingStyle') || null,
            bowlingStyle: text(form, 'bowlingStyle'),
          }
        : { preferredFoot: text(form, 'preferredFoot') || null }),
    });
  }
  const year = new Date().getFullYear();
  return (
    <form className="me-form" onSubmit={submit}>
      <label className="me-field me-field--wide">
        <span>Name on scorecards</span>
        <input
          name="displayName"
          required
          minLength={2}
          maxLength={120}
          defaultValue={profile?.displayName ?? defaultName}
          autoFocus
        />
      </label>
      <label className="me-field">
        <span>Name in Bangla (optional)</span>
        <input name="nameBn" maxLength={120} defaultValue={profile?.nameBn ?? ''} lang="bn" />
      </label>
      <label className="me-field">
        <span>{sport === 'cricket' ? 'Main role' : 'Position'}</span>
        <select name="primaryRole" defaultValue={profile?.primaryRole ?? ''}>
          <option value="">Not set</option>
          {playerRoles[sport].map((role) => (
            <option key={role.value} value={role.value}>
              {role.label}
            </option>
          ))}
        </select>
      </label>
      {sport === 'cricket' ? (
        <>
          <label className="me-field">
            <span>Batting</span>
            <select name="battingStyle" defaultValue={profile?.battingStyle ?? ''}>
              <option value="">Not set</option>
              <option value="RIGHT_HAND">Right-hand bat</option>
              <option value="LEFT_HAND">Left-hand bat</option>
            </select>
          </label>
          <label className="me-field">
            <span>Bowling (optional)</span>
            <input
              name="bowlingStyle"
              maxLength={60}
              placeholder="e.g. Right-arm off spin"
              defaultValue={profile?.bowlingStyle ?? ''}
            />
          </label>
        </>
      ) : (
        <label className="me-field">
          <span>Stronger foot</span>
          <select name="preferredFoot" defaultValue={profile?.preferredFoot ?? ''}>
            <option value="">Not set</option>
            <option value="RIGHT">Right</option>
            <option value="LEFT">Left</option>
            <option value="BOTH">Both</option>
          </select>
        </label>
      )}
      <label className="me-field">
        <span>Favourite shirt number</span>
        <input
          name="preferredNumber"
          type="number"
          min={0}
          max={999}
          inputMode="numeric"
          defaultValue={profile?.preferredNumber ?? ''}
        />
      </label>
      <label className="me-field">
        <span>Town or city</span>
        <input name="city" maxLength={80} defaultValue={profile?.city ?? ''} placeholder="Dhaka" />
      </label>
      <label className="me-field">
        <span>Country code</span>
        <input
          name="country"
          maxLength={2}
          minLength={2}
          pattern="[A-Za-z]{2}"
          defaultValue={profile?.country ?? 'BD'}
        />
      </label>
      <label className="me-field">
        <span>Birth year (optional)</span>
        <input
          name="birthYear"
          type="number"
          min={1930}
          max={year - 5}
          inputMode="numeric"
          defaultValue={profile?.birthYear ?? ''}
        />
      </label>
      <label className="me-field me-field--wide">
        <span>About you (optional)</span>
        <textarea name="bio" maxLength={500} rows={3} defaultValue={profile?.bio ?? ''} />
      </label>
      <fieldset className="me-contact me-field--wide">
        <legend>Contact for organizers (optional)</legend>
        <p className="me-note">
          Anything you fill in here is shown on your public profile so organizers can reach you.
          Leave a box empty to keep it private.
        </p>
        <label className="me-field">
          <span>Phone</span>
          <input
            name="contactPhone"
            type="tel"
            inputMode="tel"
            maxLength={32}
            placeholder="+880 1712-345678"
            defaultValue={profile?.contactPhone ?? ''}
          />
        </label>
        <label className="me-field">
          <span>WhatsApp</span>
          <input
            name="contactWhatsapp"
            type="tel"
            inputMode="tel"
            maxLength={32}
            placeholder="+880 1712-345678"
            defaultValue={profile?.contactWhatsapp ?? ''}
          />
        </label>
        <label className="me-field">
          <span>Email</span>
          <input
            name="contactEmail"
            type="email"
            maxLength={160}
            defaultValue={profile?.contactEmail ?? ''}
          />
        </label>
        <label className="me-field">
          <span>Facebook</span>
          <input
            name="facebookUrl"
            maxLength={300}
            placeholder="facebook.com/your.name"
            defaultValue={profile?.facebookUrl ?? ''}
          />
        </label>
      </fieldset>
      <p className="me-note me-field--wide">
        Everything else on this form is public too. Your account email is never shown.
      </p>
      <div className="me-actions me-field--wide">
        <button type="button" className="hp-btn me-btn-quiet" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="hp-btn hp-btn--amber" disabled={busy}>
          {busy ? 'Saving…' : profile ? 'Save changes' : `Create ${sport} profile`}
        </button>
      </div>
    </form>
  );
}

export function PlayerProfileDashboardClient({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const [user, setUser] = useState<{ displayName: string } | null>();
  const [profiles, setProfiles] = useState<MyProfile[]>([]);
  const [editing, setEditing] = useState<PlayerSport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState('');

  async function load() {
    const result = await apiRequest<{ items: MyProfile[] }>(apiUrl, '/me/player-profiles');
    setProfiles(result.items);
  }

  useEffect(() => {
    apiRequest<{ displayName: string }>(apiUrl, '/auth/me')
      .then(async (me) => {
        setUser(me);
        await load();
      })
      .catch(() => {
        setUser(null);
        router.replace('/auth/login?next=/dashboard/player-profile');
      });
  }, [apiUrl, router]);

  async function save(sport: PlayerSport, body: Record<string, unknown>) {
    const existing = profiles.find((profile) => profile.sport === sport);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await apiRequest<MyProfile>(
        apiUrl,
        existing ? `/me/player-profiles/${existing.id}` : '/me/player-profiles',
        {
          method: existing ? 'PATCH' : 'POST',
          body: JSON.stringify(existing ? body : { ...body, sport }),
        },
      );
      await load();
      setEditing(null);
      setNotice(
        existing
          ? 'Your profile was saved.'
          : `Your ${sport} profile is ready. Give organizers the ID ${saved.code}.`,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The profile could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadPhoto(profile: MyProfile, file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      await apiRequest(apiUrl, `/me/player-profiles/${profile.id}/photo`, {
        method: 'POST',
        body: form,
      });
      await load();
      setNotice('Photo updated.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The photo could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('');
    }
  }

  return (
    <OrganizerDashboardShell title="Player profile" eyebrow="Your workspace">
      <div className="pp-dash me-main">
        <p className="me-intro">
          Make one profile for each sport you play. Give your PlaySync ID to any organizer and they
          can add you to their team. Your stats then build up on your{' '}
          <Link href="/players">public player page</Link>.
        </p>
        {user === undefined ? <p className="pp-loading">Loading…</p> : null}

        {notice ? (
          <p className="me-banner me-banner--ok" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="me-banner me-banner--error" role="alert">
            {error}
          </p>
        ) : null}

        {user
          ? sports.map((sport) => {
              const profile = profiles.find((entry) => entry.sport === sport);
              const photoUrl = profile
                ? playerPhotoUrl(apiUrl, profile.code, profile.photoVersion)
                : null;
              return (
                <section key={sport} className="me-card" aria-labelledby={`me-${sport}`}>
                  <header className="me-card__head">
                    <SportIcon sport={sport} />
                    <h2 id={`me-${sport}`}>{sportName[sport]}</h2>
                    {profile && editing !== sport ? (
                      <button
                        type="button"
                        className="hp-btn me-btn-quiet"
                        onClick={() => setEditing(sport)}
                      >
                        Edit
                      </button>
                    ) : null}
                  </header>

                  {editing === sport ? (
                    <ProfileForm
                      sport={sport}
                      profile={profile}
                      defaultName={user.displayName}
                      busy={busy}
                      onSubmit={(body) => void save(sport, body)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : profile ? (
                    <div className="me-profile">
                      <label className="me-photo" title="Change photo">
                        <PlayerAvatar
                          name={profile.displayName}
                          code={profile.code}
                          photoUrl={photoUrl}
                          size="lg"
                        />
                        <span>{photoUrl ? 'Change photo' : 'Add photo'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="ps-visually-hidden"
                          disabled={busy}
                          onChange={(event) => void uploadPhoto(profile, event.target.files?.[0])}
                        />
                      </label>
                      <div className="me-profile__text">
                        <strong>{profile.displayName}</strong>
                        <small>
                          {[roleLabel(profile.primaryRole), profile.city]
                            .filter(Boolean)
                            .join(', ') || 'Add your role and town'}
                        </small>
                        <small>
                          {profile.linkedTeams
                            ? `Used by ${profile.linkedTeams} ${profile.linkedTeams === 1 ? 'organizer' : 'organizers'}`
                            : 'Not in a team yet'}
                        </small>
                      </div>
                      <div className="pp-id me-id">
                        <span>Your PlaySync ID</span>
                        <button
                          type="button"
                          onClick={() => void copy(profile.code)}
                          aria-label={`Copy ID ${profile.code}`}
                        >
                          <code>{profile.code}</code>
                          <small aria-live="polite">
                            {copied === profile.code ? 'Copied' : 'Copy'}
                          </small>
                        </button>
                        <Link href={`/players/${profile.code}`} className="hp-more">
                          View public profile
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="me-empty">
                      <p>
                        {sport === 'cricket'
                          ? 'Track your runs, wickets and catches across every tournament.'
                          : 'Track your goals, assists and clean sheets across every tournament.'}
                      </p>
                      <button
                        type="button"
                        className="hp-btn hp-btn--amber"
                        onClick={() => setEditing(sport)}
                      >
                        Create {sport} profile
                      </button>
                    </div>
                  )}
                </section>
              );
            })
          : null}
      </div>
    </OrganizerDashboardShell>
  );
}
