'use client';

import type { ReactNode } from 'react';

export type PlayerOption = {
  id: string;
  name: string;
  meta?: string | undefined;
  tag?: string | undefined;
  disabled?: boolean | undefined;
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Large tappable player cards; `selected` order decides the badge (e.g. striker first). */
export function PlayerChips({
  players,
  selected,
  labels,
  onSelect,
  empty = 'No players available.',
}: {
  players: PlayerOption[];
  selected: string[];
  labels?: string[];
  onSelect: (id: string) => void;
  empty?: string;
}) {
  if (!players.length) return <p className="cs-empty">{empty}</p>;
  return (
    <div className="cs-chips">
      {players.map((player) => {
        const index = selected.indexOf(player.id);
        return (
          <button
            key={player.id}
            type="button"
            className="cs-chip"
            aria-pressed={index >= 0}
            disabled={player.disabled}
            onClick={() => onSelect(player.id)}
          >
            <span className="cs-chip__avatar" aria-hidden="true">
              {initials(player.name)}
            </span>
            <span className="cs-chip__text">
              <strong>{player.name}</strong>
              {player.meta ? <small>{player.meta}</small> : null}
            </span>
            {index >= 0 && labels?.[index] ? (
              <em className="cs-chip__tag cs-chip__tag--selected">{labels[index]}</em>
            ) : player.tag ? (
              <em className="cs-chip__tag">{player.tag}</em>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Two to four equal options, used for toss, decision and similar single choices. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | '';
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="cs-segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ballTone(label: string) {
  if (/W$/.test(label) && !label.endsWith('WD')) return 'wicket';
  if (label.includes('WD') || label.includes('NB')) return 'extra';
  if (label.endsWith('B') || label.endsWith('LB')) return 'bye';
  if (label === '4') return 'four';
  if (label === '6') return 'six';
  if (label === '0') return 'dot';
  return 'run';
}

export function BallChip({ label }: { label: string }) {
  const tone = ballTone(label);
  const text = label === '0' ? '•' : label.replace(/^0W$/, 'W');
  return <span className={`cs-ball cs-ball--${tone}`}>{text}</span>;
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="cs-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  tone,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tone?: 'accent' | 'warning' | 'success';
  children?: ReactNode;
}) {
  return (
    <section className={`cs-panel${tone ? ` cs-panel--${tone}` : ''}`}>
      <header className="cs-panel__header">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {actions ? <div className="cs-panel__actions">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}
