'use client';

import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

type Tone = 'brand' | 'neutral' | 'success' | 'warning' | 'danger' | 'live';
type Size = 'sm' | 'md' | 'lg';

function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(' ');
}

export function PlaySyncMark({ compact = false }: Readonly<{ compact?: boolean }>) {
  return (
    <span className={cx('ps-mark', compact && 'ps-mark--compact')} aria-hidden="true">
      {/* A play button inside two sync arrows: start the match, every screen follows. */}
      <svg viewBox="0 0 48 48" focusable="false">
        <rect width="48" height="48" rx="12" fill="#0F3D2E" />
        <g fill="none" stroke="#F5F7F2" strokeWidth="3" strokeLinecap="round">
          <path d="M10.8 19.2A14 14 0 0 1 35.4 15.8" />
          <path d="M37.2 28.8A14 14 0 0 1 12.6 32.2" />
        </g>
        <g fill="#F5F7F2">
          <path d="M38.6 17.6 L36.9 11.6 L32.4 16.6 Z" />
          <path d="M9.4 30.4 L11.1 36.4 L15.6 31.4 Z" />
        </g>
        <path
          d="M20 16.6 L32.6 24 L20 31.4 Z"
          fill="#F2B33D"
          stroke="#F2B33D"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
    size?: Size;
    loading?: boolean;
  }
>(function Button(
  { children, className, variant = 'primary', size = 'md', loading = false, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cx('ps-button', `ps-button--${variant}`, `ps-button--${size}`, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <span className="ps-spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
});

type FieldProps = {
  label?: string | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  hideLabel?: boolean | undefined;
};

function Field({
  id,
  label,
  hint,
  error,
  hideLabel,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  const descriptionId = hint || error ? `${id}-description` : undefined;
  return (
    <div className={cx('ps-field', error && 'ps-field--error')}>
      {label ? (
        <label className={cx('ps-label', hideLabel && 'ps-visually-hidden')} htmlFor={id}>
          {label}
        </label>
      ) : null}
      {children}
      {descriptionId ? (
        <p className="ps-field__message" id={descriptionId}>
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & FieldProps
>(function Input({ className, id: suppliedId, label, hint, error, hideLabel, ...props }, ref) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  return (
    <Field {...{ id, label, hint, error, hideLabel }}>
      <input
        ref={ref}
        id={id}
        className={cx('ps-control', className)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={hint || error ? `${id}-description` : undefined}
        {...props}
      />
    </Field>
  );
});

export const SearchInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & FieldProps
>(function SearchInput({ className, label = 'Search', ...props }, ref) {
  return (
    <div className="ps-search">
      <span className="ps-search__icon" aria-hidden="true">
        ⌕
      </span>
      <Input
        ref={ref}
        type="search"
        className={cx('ps-control--search', className)}
        label={label}
        hideLabel
        {...props}
      />
    </div>
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps
>(function Textarea({ className, id: suppliedId, label, hint, error, hideLabel, ...props }, ref) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  return (
    <Field {...{ id, label, hint, error, hideLabel }}>
      <textarea
        ref={ref}
        id={id}
        className={cx('ps-control ps-textarea', className)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={hint || error ? `${id}-description` : undefined}
        {...props}
      />
    </Field>
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> &
    FieldProps & { options: Array<{ label: string; value: string }> }
>(function Select(
  { className, id: suppliedId, label, hint, error, hideLabel, options, ...props },
  ref,
) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  return (
    <Field {...{ id, label, hint, error, hideLabel }}>
      <select
        ref={ref}
        id={id}
        className={cx('ps-control ps-select', className)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={hint || error ? `${id}-description` : undefined}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
});

export function Checkbox({
  label,
  description,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string }) {
  const id = props.id ?? useId();
  return (
    <label className="ps-choice" htmlFor={id}>
      <input id={id} type="checkbox" {...props} />
      <span className="ps-choice__indicator" aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        {description ? <small>{description}</small> : null}
      </span>
    </label>
  );
}

export function Radio({
  label,
  description,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string }) {
  const id = props.id ?? useId();
  return (
    <label className="ps-choice ps-choice--radio" htmlFor={id}>
      <input id={id} type="radio" {...props} />
      <span className="ps-choice__indicator" aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        {description ? <small>{description}</small> : null}
      </span>
    </label>
  );
}

export function Switch({
  label,
  checked,
  defaultChecked,
  disabled,
  onCheckedChange,
}: {
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  disabled?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  const [internal, setInternal] = useState(defaultChecked ?? false);
  const active = checked ?? internal;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      className="ps-switch"
      disabled={disabled}
      onClick={() => {
        const next = !active;
        setInternal(next);
        onCheckedChange?.(next);
      }}
    >
      <span className="ps-switch__track" aria-hidden="true">
        <span />
      </span>
      <span>{label}</span>
    </button>
  );
}

export function DateTimeControls({
  dateLabel = 'Date',
  timeLabel = 'Time',
  name = 'schedule',
}: {
  dateLabel?: string;
  timeLabel?: string;
  name?: string;
}) {
  return (
    <div className="ps-date-time">
      <Input label={dateLabel} type="date" name={`${name}-date`} />
      <Input label={timeLabel} type="time" name={`${name}-time`} />
    </div>
  );
}

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  variant?: 'modal' | 'drawer' | 'alert';
};

function DialogSurface({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  variant = 'modal',
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={cx('ps-dialog', `ps-dialog--${variant}`)}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={() => onOpenChange(false)}
      onCancel={() => onOpenChange(false)}
      onClick={(event) => {
        if (event.target === dialogRef.current) onOpenChange(false);
      }}
    >
      <div className="ps-dialog__surface">
        <header className="ps-dialog__header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description ? <p id={descriptionId}>{description}</p> : null}
          </div>
          <button
            type="button"
            className="ps-icon-button"
            aria-label={`Close ${title}`}
            onClick={() => onOpenChange(false)}
          >
            ×
          </button>
        </header>
        <div className="ps-dialog__content">{children}</div>
        {footer ? <footer className="ps-dialog__footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}

export function Modal(props: DialogProps) {
  return <DialogSurface {...props} variant="modal" />;
}

export function Drawer(props: DialogProps) {
  return <DialogSurface {...props} variant="drawer" />;
}

export function AlertDialog(props: DialogProps) {
  return <DialogSurface {...props} variant="alert" />;
}

export function ConfirmAction({
  triggerLabel,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
  onConfirm,
}: {
  triggerLabel: string;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
  onConfirm?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={() => setOpen(true)}>
        {triggerLabel}
      </Button>
      <AlertDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={tone === 'danger' ? 'danger' : 'primary'}
              onClick={() => {
                onConfirm?.();
                setOpen(false);
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        <p>This action only affects the current preview in Milestone 2.</p>
      </AlertDialog>
    </>
  );
}

type ToastMessage = { id: number; title: string; description?: string; tone?: Tone };
const ToastContext = createContext<{ push: (toast: Omit<ToastMessage, 'id'>) => void } | null>(
  null,
);

export function ToastProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextId = useRef(0);
  const push = (toast: Omit<ToastMessage, 'id'>) => {
    const id = ++nextId.current;
    setToasts((current) => [...current, { ...toast, id }]);
    globalThis.setTimeout(
      () => setToasts((current) => current.filter((item) => item.id !== id)),
      4500,
    );
  };
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="ps-toast-region" aria-live="polite" aria-label="Notifications">
        {toasts.map((toast) => (
          <div className={cx('ps-toast', `ps-toast--${toast.tone ?? 'neutral'}`)} key={toast.id}>
            <div>
              <strong>{toast.title}</strong>
              {toast.description ? <p>{toast.description}</p> : null}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}

export function ToastExample() {
  const { push } = useToast();
  return (
    <Button
      variant="secondary"
      onClick={() =>
        push({ title: 'Preview saved', description: 'Your local design preference was updated.' })
      }
    >
      Show toast
    </Button>
  );
}

export function Tabs({
  items,
  defaultValue,
}: {
  items: Array<{ value: string; label: string; content: ReactNode }>;
  defaultValue?: string;
}) {
  const [active, setActive] = useState(defaultValue ?? items[0]?.value);
  const baseId = useId();
  const select = (index: number) => setActive(items[index]?.value);
  return (
    <div className="ps-tabs">
      <div className="ps-tabs__list" role="tablist" aria-label="Content sections">
        {items.map((item, index) => (
          <button
            key={item.value}
            id={`${baseId}-tab-${item.value}`}
            type="button"
            role="tab"
            aria-selected={active === item.value}
            aria-controls={`${baseId}-panel-${item.value}`}
            tabIndex={active === item.value ? 0 : -1}
            onClick={() => setActive(item.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') select((index + 1) % items.length);
              if (event.key === 'ArrowLeft') select((index - 1 + items.length) % items.length);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item) => (
        <div
          key={item.value}
          id={`${baseId}-panel-${item.value}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${item.value}`}
          hidden={active !== item.value}
          tabIndex={0}
          className="ps-tabs__panel"
        >
          {item.content}
        </div>
      ))}
    </div>
  );
}

export function Table({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, ReactNode>>;
}) {
  return (
    <div className="ps-table-wrap" tabIndex={0}>
      <table className="ps-table">
        <caption className="ps-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column) => (
                <td key={column.key}>{row[column.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange?: (page: number) => void;
}) {
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1);
  return (
    <nav className="ps-pagination" aria-label="Pagination">
      <Button
        size="sm"
        variant="outline"
        disabled={page <= 1}
        onClick={() => onPageChange?.(page - 1)}
      >
        Previous
      </Button>
      <div>
        {pages.map((number) => (
          <button
            type="button"
            key={number}
            aria-current={number === page ? 'page' : undefined}
            aria-label={`Page ${number}`}
            onClick={() => onPageChange?.(number)}
          >
            {number}
          </button>
        ))}
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={page >= totalPages}
        onClick={() => onPageChange?.(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: Readonly<{ children: ReactNode; tone?: Tone }>) {
  return <span className={cx('ps-badge', `ps-badge--${tone}`)}>{children}</span>;
}

export function Avatar({ name, src, size = 'md' }: { name: string; src?: string; size?: Size }) {
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2);
  return (
    <span className={cx('ps-avatar', `ps-avatar--${size}`)}>
      {src ? <img src={src} alt="" /> : <span aria-hidden="true">{initials}</span>}
      <span className="ps-visually-hidden">{name}</span>
    </span>
  );
}

export function Dropdown({ label, children }: Readonly<{ label: ReactNode; children: ReactNode }>) {
  return (
    <details className="ps-dropdown">
      <summary>{label}</summary>
      <div className="ps-dropdown__menu">{children}</div>
    </details>
  );
}

export function DropdownItem({
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button type="button" role="menuitem" {...props}>
      {children}
    </button>
  );
}

export function Card({
  title,
  description,
  children,
  className,
  id,
}: Readonly<{
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  id?: string;
}>) {
  return (
    <section className={cx('ps-card', className)} id={id}>
      {title || description ? (
        <header className="ps-card__header">
          {title ? <h2>{title}</h2> : null}
          {description ? <p>{description}</p> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="ps-state">
      <span className="ps-state__art" aria-hidden="true">
        ◇
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  onRetry,
}: {
  title?: string;
  description: string;
  onRetry?: () => void;
}) {
  return (
    <div className="ps-state ps-state--error" role="alert">
      <span className="ps-state__art" aria-hidden="true">
        !
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
    </div>
  );
}

export function Skeleton({
  lines = 3,
  label = 'Loading content',
}: {
  lines?: number;
  label?: string;
}) {
  return (
    <div className="ps-skeleton" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}

export function FileUpload({
  label = 'Upload file',
  accept,
  maxSizeLabel = 'PNG, JPG or PDF up to 5 MB',
  onChange,
}: {
  label?: string;
  accept?: string;
  maxSizeLabel?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const id = useId();
  return (
    <label className="ps-upload" htmlFor={id}>
      <input id={id} type="file" accept={accept} onChange={onChange} />
      <span className="ps-upload__icon" aria-hidden="true">
        ↑
      </span>
      <strong>{label}</strong>
      <small>{maxSizeLabel}</small>
    </label>
  );
}

export function Breadcrumb({ items }: { items: Array<{ label: string; href?: string }> }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="ps-breadcrumb">
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            {item.href && index < items.length - 1 ? (
              <a href={item.href}>{item.label}</a>
            ) : (
              <span aria-current={index === items.length - 1 ? 'page' : undefined}>
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function StatCard({
  label,
  value,
  change,
  tone = 'brand',
}: {
  label: string;
  value: string;
  change?: string;
  tone?: Tone;
}) {
  return (
    <article className={cx('ps-stat', `ps-stat--${tone}`)}>
      <p>{label}</p>
      <strong>{value}</strong>
      {change ? <small>{change}</small> : null}
    </article>
  );
}

export type NavItem = { label: string; href: string; icon?: string; active?: boolean };

export function Header({
  title,
  eyebrow,
  actions,
  onMenuClick,
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  onMenuClick?: () => void;
}) {
  return (
    <header className="ps-header">
      {onMenuClick ? (
        <button
          className="ps-menu-button"
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
        >
          ☰
        </button>
      ) : null}
      <div className="ps-header__title">
        {eyebrow ? <span>{eyebrow}</span> : null}
        <h1>{title}</h1>
      </div>
      <div className="ps-header__actions">{actions}</div>
    </header>
  );
}

export function DashboardSidebar({
  label = 'PlaySync',
  items,
  footer,
  open = false,
  onClose,
}: {
  label?: string;
  items: NavItem[];
  footer?: ReactNode;
  open?: boolean;
  onClose?: () => void;
}) {
  const [currentPath, setCurrentPath] = useState('');

  useEffect(() => {
    setCurrentPath(globalThis.location?.pathname ?? '');
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Close menu"
        className={cx('ps-sidebar-backdrop', open && 'is-open')}
        onClick={onClose}
      />
      <aside className={cx('ps-sidebar', open && 'is-open')} aria-label={`${label} navigation`}>
        <a href="/" className="ps-sidebar__brand" aria-label={`${label} home`}>
          <PlaySyncMark />
          <strong>{label}</strong>
        </a>
        <nav>
          <span className="ps-sidebar__section-label">Workspace</span>
          {items.map((item) => {
            const isActive =
              item.active ||
              (item.href === '/dashboard'
                ? currentPath === item.href
                : currentPath.startsWith(item.href));
            return (
              <a
                href={item.href}
                key={item.label}
                className={cx(isActive && 'is-active')}
                aria-current={isActive ? 'page' : undefined}
              >
                <span aria-hidden="true">{item.icon ?? '•'}</span>
                {item.label}
              </a>
            );
          })}
        </nav>
        {footer ? <div className="ps-sidebar__footer">{footer}</div> : null}
      </aside>
    </>
  );
}

export function MobileBottomNavigation({ items }: { items: NavItem[] }) {
  return (
    <nav className="ps-bottom-nav" aria-label="Primary mobile navigation">
      {items.slice(0, 5).map((item) => (
        <a
          key={item.label}
          href={item.href}
          className={cx(item.active && 'is-active')}
          aria-current={item.active ? 'page' : undefined}
        >
          <span aria-hidden="true">{item.icon ?? '•'}</span>
          {item.label}
        </a>
      ))}
    </nav>
  );
}

const defaultDashboardItems: NavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: 'O' },
  { label: 'Tournaments & matches', href: '/dashboard/tournaments', icon: 'T' },
  { label: 'Player profile', href: '/dashboard/player-profile', icon: 'P' },
];

export function OrganizerDashboardShell({
  children,
  title = 'Tournament overview',
  eyebrow = 'Organizer workspace',
}: Readonly<{ children: ReactNode; title?: string; eyebrow?: string }>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ps-dashboard-shell">
      <DashboardSidebar
        items={defaultDashboardItems}
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <div className="ps-workspace-status">
            <span aria-hidden="true" />
            <div>
              <strong>Local workspace</strong>
              <small>Private development environment</small>
            </div>
          </div>
        }
      />
      <main className="ps-dashboard-main">
        <Header
          title={title}
          eyebrow={eyebrow}
          onMenuClick={() => setOpen(true)}
          actions={<Badge tone="success">System ready</Badge>}
        />
        <div className="ps-dashboard-content">{children}</div>
      </main>
    </div>
  );
}

export function SuperAdminShell({ children }: Readonly<{ children: ReactNode }>) {
  const [open, setOpen] = useState(false);
  const items: NavItem[] = [
    { label: 'Platform health', href: '/admin', icon: '⌁', active: true },
    { label: 'Organizations', href: '#organizations', icon: '◇' },
    { label: 'Packages', href: '#packages', icon: '▣' },
    { label: 'Audit trail', href: '#audit', icon: '≡' },
  ];
  return (
    <div className="ps-dashboard-shell ps-admin-shell">
      <DashboardSidebar
        label="PlaySync Admin"
        items={items}
        open={open}
        onClose={() => setOpen(false)}
        footer={<Badge tone="warning">Local environment</Badge>}
      />
      <main className="ps-dashboard-main">
        <Header
          title="Platform overview"
          eyebrow="Super administrator"
          onMenuClick={() => setOpen(true)}
          actions={<Avatar name="System Admin" />}
        />
        <div className="ps-dashboard-content">{children}</div>
      </main>
    </div>
  );
}

export function PublicMarketingShell({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="ps-marketing-shell">
      <header className="ps-marketing-header">
        <a href="/" className="ps-wordmark" aria-label="PlaySync home">
          <PlaySyncMark />
          <strong>PlaySync</strong>
        </a>
        <nav aria-label="Main navigation">
          <a href="#platform">Platform</a>
          <a href="#sports">Sports</a>
          <a href="#broadcast">Broadcast</a>
        </nav>
        <div>
          <a href="/auth" className="ps-text-link">
            Sign in
          </a>
          <a href="/dashboard" className="ps-button ps-button--primary ps-button--md">
            Open local demo
          </a>
        </div>
      </header>
      <main>{children}</main>
      <footer className="ps-marketing-footer">
        <a href="/" className="ps-wordmark">
          <PlaySyncMark compact />
          <strong>PlaySync</strong>
        </a>
        <p>Built for every match, from local grounds to live broadcasts.</p>
      </footer>
    </div>
  );
}

export function AuthenticationShell({
  title,
  description,
  children,
}: Readonly<{ title: string; description: string; children: ReactNode }>) {
  return (
    <main className="ps-auth-shell">
      <section className="ps-auth-story">
        <a href="/" className="ps-wordmark">
          <PlaySyncMark />
          <strong>PlaySync</strong>
        </a>
        <div>
          <Badge tone="live">LIVE PLATFORM</Badge>
          <h1>One match. Every screen. Perfectly in sync.</h1>
          <p>Run tournaments, live scores, and broadcasts from one dependable workspace.</p>
        </div>
      </section>
      <section className="ps-auth-panel">
        <div className="ps-auth-form">
          <a href="/" className="ps-auth-back">
            ← Back to home
          </a>
          <header>
            <h1>{title}</h1>
            <p>{description}</p>
          </header>
          {children}
        </div>
      </section>
    </main>
  );
}

export function PublicTournamentShell({
  tournament,
  status,
  slug,
  links,
  children,
}: Readonly<{
  tournament: string;
  status?: string;
  slug?: string;
  /** Page-specific navigation; replaces the default Overview, Fixtures and Standings links. */
  links?: ReadonlyArray<{ label: string; href: string }>;
  children: ReactNode;
}>) {
  const tournamentBase = slug ? `/tournaments/${encodeURIComponent(slug)}` : '';
  const navigation =
    links ??
    (slug
      ? [
          { label: 'Overview', href: tournamentBase },
          { label: 'Fixtures', href: `${tournamentBase}/fixtures` },
          { label: 'Standings', href: `${tournamentBase}/standings` },
        ]
      : []);
  return (
    <div className="ps-tournament-shell">
      <header className="ps-tournament-header">
        <a href="/" className="ps-wordmark">
          <PlaySyncMark compact />
          <strong>PlaySync</strong>
        </a>
        <div>
          <strong>{tournament}</strong>
          {status ? <Badge tone={status === 'ACTIVE' ? 'live' : 'brand'}>{status}</Badge> : null}
        </div>
        {navigation.length ? (
          <nav aria-label="Tournament navigation">
            {navigation.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </nav>
        ) : null}
      </header>
      <main>{children}</main>
    </div>
  );
}

export function ScorerShell({
  matchLabel,
  status,
  navigation = true,
  children,
}: Readonly<{
  matchLabel: string;
  /** Replaces the default "Online" badge, e.g. with a live sync indicator. */
  status?: ReactNode;
  /** Set to false when the page brings its own in-page navigation. */
  navigation?: boolean;
  children: ReactNode;
}>) {
  const items: NavItem[] = [
    { label: 'Score', href: '#score', icon: '●', active: true },
    { label: 'Timeline', href: '#timeline', icon: '≡' },
    { label: 'Match', href: '#match', icon: '◎' },
    { label: 'More', href: '#more', icon: '•••' },
  ];
  return (
    <div className={cx('ps-scorer-shell', !navigation && 'ps-scorer-shell--plain')}>
      <header>
        <div>
          <span>Scorer console</span>
          <h1>{matchLabel}</h1>
        </div>
        {status ?? <Badge tone="success">Online</Badge>}
      </header>
      <main>{children}</main>
      {navigation ? <MobileBottomNavigation items={items} /> : null}
    </div>
  );
}

export function ObsOverlayShell({ children }: Readonly<{ children: ReactNode }>) {
  return <main className="ps-obs-shell">{children}</main>;
}

export function HealthShell({
  title,
  appUrl,
  apiUrl,
  children,
  transparent = false,
}: Readonly<{
  title: string;
  appUrl: string;
  apiUrl: string;
  children?: ReactNode;
  transparent?: boolean;
}>) {
  return (
    <main className={cx('ps-health', transparent && 'ps-health--transparent')}>
      <Badge tone="success">Local service ready</Badge>
      <h1>{title}</h1>
      <dl>
        <div>
          <dt>Application URL</dt>
          <dd>{appUrl}</dd>
        </div>
        <div>
          <dt>API URL</dt>
          <dd>{apiUrl}</dd>
        </div>
      </dl>
      {children}
    </main>
  );
}
