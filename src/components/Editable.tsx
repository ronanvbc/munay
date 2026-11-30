import { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../../shared/logic';

/**
 * Local draft of a stored value. Edits are committed once (on blur, Enter or unmount) instead of
 * per keystroke, so the history records one entry per edit.
 */
function useDraft(value: string, onCommit: (v: string) => void) {
  const [draft, setDraft] = useState(value);
  const latest = useRef({ draft, value, onCommit });
  latest.current = { draft, value, onCommit };

  useEffect(() => setDraft(value), [value]);
  useEffect(
    () => () => {
      const l = latest.current;
      if (l.draft !== l.value) l.onCommit(l.draft);
    },
    [],
  );

  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return { draft, setDraft, commit };
}

interface TextProps {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
}

export function EditableText({ value, onCommit, label, placeholder, className }: TextProps) {
  const { draft, setDraft, commit } = useDraft(value, onCommit);
  return (
    <input
      className={`editable ${className ?? ''}`}
      value={draft}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft.trim()) commit();
        else setDraft(value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          // Revert the field instead of closing the surrounding dialog.
          setDraft(value);
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    />
  );
}

export function DateField({
  value,
  onCommit,
  label,
  min,
  max,
}: {
  value: string | null;
  onCommit: (v: string | null) => void;
  label: string;
  /** Límites del calendario (AAAA-MM-DD), p. ej. que el fin no sea anterior al inicio. */
  min?: string | null;
  max?: string | null;
}) {
  const { draft, setDraft, commit } = useDraft(value ?? '', (v) => onCommit(v || null));
  return (
    <input
      type="date"
      className="date-input"
      value={draft}
      aria-label={label}
      min={min ?? undefined}
      max={max ?? undefined}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
    />
  );
}

export function ColorPicker({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Color ${c}`}
          className={`swatch${value === c ? ' swatch-on' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  );
}
