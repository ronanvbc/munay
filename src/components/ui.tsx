import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Label, Priority, User } from '../../shared/types';
import { colorFor, fold, initials } from '../lib/format';

export function Avatar({ user, name, size = 20 }: { user?: User; name?: string; size?: number }) {
  const label = user?.name ?? name ?? '?';
  return (
    <span
      className="avatar"
      title={label}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42), background: colorFor(user?.id ?? label) }}
      aria-hidden
    >
      {initials(label)}
    </span>
  );
}

export function AvatarStack({ users, max = 4 }: { users: User[]; max?: number }) {
  return (
    <span className="avatar-stack" role="img" aria-label={users.map((u) => u.name).join(', ')}>
      {users.slice(0, max).map((u) => (
        <Avatar key={u.id} user={u} size={22} />
      ))}
      {users.length > max && <span className="avatar avatar-more">+{users.length - max}</span>}
    </span>
  );
}

/** Signal-bar style priority glyph. */
export function PriorityIcon({ priority, size = 14 }: { priority: Priority; size?: number }) {
  const { t } = useTranslation();
  const title = t(($) => $.priority[priority]);
  if (priority === 'urgente') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className="prio prio-urgente" role="img" aria-label={title}>
        <rect x="1" y="1" width="14" height="14" rx="3" fill="currentColor" />
        <rect x="7.1" y="3.5" width="1.8" height="6" rx="0.9" fill="var(--panel)" />
        <circle cx="8" cy="12" r="1.1" fill="var(--panel)" />
      </svg>
    );
  }
  if (priority === 'ninguna') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" className="prio prio-ninguna" role="img" aria-label={title}>
        {[2, 7, 12].map((x) => (
          <rect key={x} x={x} y="7.2" width="2.6" height="1.6" rx="0.8" fill="currentColor" />
        ))}
      </svg>
    );
  }
  const level = { baja: 1, media: 2, alta: 3 }[priority];
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className="prio" role="img" aria-label={title}>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={2 + i * 4.5} y={10 - i * 3.5} width="3" height={4 + i * 3.5} rx="1" fill="currentColor" opacity={i < level ? 1 : 0.28} />
      ))}
    </svg>
  );
}

export function LabelChip({ label }: { label: Label }) {
  return (
    <span className="label-chip">
      <span className="dot" style={{ background: label.color }} aria-hidden />
      {label.name}
    </span>
  );
}

export function StateDot({ color }: { color?: string }) {
  return <span className="state-dot" style={{ borderColor: color, background: `${color}33` }} aria-hidden />;
}

/** Closes on outside press or Escape. */
export function Popover({
  anchor,
  onClose,
  children,
  align = 'left',
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  align?: 'left' | 'right';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect();
    const p = ref.current.getBoundingClientRect();
    const left = align === 'right' ? a.right - p.width : a.left;
    const below = a.bottom + 4;
    const top = below + p.height > window.innerHeight - 8 ? Math.max(8, a.top - p.height - 4) : below;
    setPos({ top, left: Math.max(8, Math.min(left, window.innerWidth - p.width - 8)) });
  }, [anchor, align]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [anchor, onClose]);

  return (
    // Measured invisibly first; opacity (not visibility) keeps autofocused fields focusable.
    <div ref={ref} className="popover" style={pos ? { top: pos.top, left: pos.left } : { opacity: 0, pointerEvents: 'none', top: 0, left: 0 }}>
      {children}
    </div>
  );
}

interface PickerOption {
  value: string;
  label: string;
  icon?: ReactNode;
}

interface PickerProps {
  /** Accessible name of the trigger button. */
  label: string;
  options: PickerOption[];
  value: string | string[];
  onChange: (value: string | string[]) => void;
  trigger: ReactNode;
  multiple?: boolean;
  className?: string;
  placeholder?: string;
  /** Return focus to the trigger after choosing (off when the caller moves focus itself). */
  restoreFocus?: boolean;
  /** With `multiple`: footer with the selected count and a button that empties the selection. */
  clearable?: boolean;
}

/**
 * Selector de propiedad: un botón que abre una lista con búsqueda. Con `multiple` cada opción lleva
 * una casilla, la lista sigue abierta al marcar y se pueden elegir varias.
 */
export function Picker({ label, options, value, onChange, trigger, multiple, className, placeholder, restoreFocus = true, clearable }: PickerProps) {
  const { t } = useTranslation('components');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const selected = Array.isArray(value) ? value : [value];
  const shown = options.filter((o) => fold(o.label).includes(fold(query)));

  const choose = (v: string) => {
    if (multiple) {
      onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
    } else {
      onChange(v);
      setOpen(false);
      if (restoreFocus) button.current?.focus();
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`picker-trigger ${className ?? ''}`}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setQuery('');
          setActive(0);
          setOpen(!open);
        }}
      >
        {trigger}
      </button>
      {open && (
        <Popover anchor={button.current} onClose={() => setOpen(false)}>
          <input
            className="popover-search"
            autoFocus
            value={query}
            placeholder={placeholder ?? t(($) => $.picker.search)}
            aria-label={t(($) => $.picker.searchLabel, { label })}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(shown.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && shown[active]) {
                e.preventDefault();
                choose(shown[active].value);
              }
            }}
          />
          <ul className="popover-list" role="listbox" aria-label={label} aria-multiselectable={multiple}>
            {shown.map((o, i) => {
              const on = selected.includes(o.value);
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`popover-item${i === active ? ' popover-item-active' : ''}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(o.value)}
                  >
                    {multiple && (
                      <span className={`popover-checkbox${on ? ' popover-checkbox-on' : ''}`} aria-hidden="true">
                        {on && <Check size={11} strokeWidth={3} />}
                      </span>
                    )}
                    {o.icon}
                    <span className="popover-label">{o.label}</span>
                    {!multiple && on && <Check size={14} className="popover-check" />}
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="popover-empty">{t(($) => $.picker.noResults)}</li>}
          </ul>
          {multiple && clearable && selected.length > 0 && (
            <div className="popover-footer">
              <span className="muted">{t(($) => $.picker.selected, { count: selected.length })}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([])}>
                {t(($) => $.picker.clear)}
              </button>
            </div>
          )}
        </Popover>
      )}
    </>
  );
}

export function TriggerText({ children }: { children: ReactNode }) {
  return (
    <span className="trigger-text">
      {children}
      <ChevronDown size={12} className="muted" />
    </span>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
