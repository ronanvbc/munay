import { Bold, Code, Heading2, Italic, List, ListChecks, type LucideIcon, Paperclip, Quote, X } from 'lucide-react';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import type { Id, User } from '../../../shared/types';
import { errorMessage } from '../../lib/api';
import { imageUrl } from '../../lib/io';
import {
  editableSegments,
  globalOffset,
  insertBlockLine,
  joinSegments,
  parseMarkdown,
  toggleTask,
  type Block,
  type Inline,
  type Segment,
} from '../../lib/markdown';
import { FILE_EXTENSIONS, fileMarkdown, IMAGE_TYPES, imageMarkdown, isImage, uploadFile, uploadImage } from '../../lib/upload';
import { FileCard } from './FileCard';
import { Lightbox, type LightboxImage } from './Lightbox';

// ---------- Rendering ----------

function renderInline(nodes: Inline[], people: User[] | undefined, onImage: (id: Id) => void): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case 'text':
        return <Fragment key={i}>{people ? withMentions(n.v, people) : n.v}</Fragment>;
      case 'strong':
        return <strong key={i}>{renderInline(n.c, people, onImage)}</strong>;
      case 'em':
        return <em key={i}>{renderInline(n.c, people, onImage)}</em>;
      case 'code':
        return <code key={i}>{n.v}</code>;
      case 'link':
        return (
          <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            {renderInline(n.c, people, onImage)}
          </a>
        );
      case 'image':
        return <ImageBlock key={i} id={n.id} alt={n.alt} onOpen={onImage} inline />;
      case 'file':
        return <FileCard key={i} id={n.id} name={n.name} />;
    }
  });
}

function withMentions(text: string, people: User[]): ReactNode {
  return text.split(/(@[\p{L}\p{N}._-]+)/u).map((part, i) => {
    const person = part.startsWith('@') && people.find((u) => u.username.toLowerCase() === part.slice(1).toLowerCase());
    return person ? (
      <span key={i} className="mention" title={person.name}>
        {part}
      </span>
    ) : (
      part
    );
  });
}

/** Imagen dentro del texto: se ve grande y al hacer clic se abre en el visor. */
function ImageBlock({ id, alt, onOpen, inline, onRemove }: { id: Id; alt: string; onOpen: (id: Id) => void; inline?: boolean; onRemove?: () => void }) {
  return (
    <span className={`md-image${inline ? '' : ' md-image-block'}`}>
      <button
        type="button"
        className="md-image-open"
        onMouseDown={(e) => onRemove && e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(id);
        }}
        aria-label={alt ? `Ampliar imagen: ${alt}` : 'Ampliar imagen'}
      >
        <img src={imageUrl(id)} alt={alt} loading="lazy" draggable={false} />
      </button>
      {onRemove && (
        <button
          type="button"
          className="thumb-remove md-image-remove"
          aria-label="Quitar imagen"
          title="Quitar imagen"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRemove}
        >
          <X size={13} />
        </button>
      )}
    </span>
  );
}

/** Imágenes de un conjunto de bloques, en orden, para poder pasar de una a otra en el visor. */
function collectImages(blocks: Block[]): LightboxImage[] {
  const out: LightboxImage[] = [];
  const walk = (nodes: Inline[]) => {
    for (const n of nodes) {
      if (n.t === 'image') out.push({ id: n.id, alt: n.alt });
      else if (n.t === 'strong' || n.t === 'em' || n.t === 'link') walk(n.c);
    }
  };
  for (const b of blocks) {
    if (b.t === 'image') out.push({ id: b.id, alt: b.alt });
    else if (b.t === 'p' || b.t === 'h' || b.t === 'quote') walk(b.c);
    else if (b.t === 'ul' || b.t === 'ol') b.items.forEach((it) => walk(it.c));
  }
  return out;
}

interface MarkdownProps {
  source: string;
  /** Highlights @mentions of these people. */
  people?: User[];
  /** Enables clicking task checkboxes. */
  onToggleTask?: (line: number) => void;
}

export function Markdown({ source, people, onToggleTask }: MarkdownProps) {
  const [viewing, setViewing] = useState<Id | null>(null);
  const blocks = parseMarkdown(source);
  const inline = (c: Inline[]) => renderInline(c, people, setViewing);

  return (
    <div className="md">
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h':
            return b.level === 1 ? <h2 key={i}>{inline(b.c)}</h2> : b.level === 2 ? <h3 key={i}>{inline(b.c)}</h3> : <h4 key={i}>{inline(b.c)}</h4>;
          case 'p':
            return <p key={i}>{inline(b.c)}</p>;
          case 'quote':
            return <blockquote key={i}>{inline(b.c)}</blockquote>;
          case 'code':
            return (
              <pre key={i}>
                <code>{b.v}</code>
              </pre>
            );
          case 'hr':
            return <hr key={i} />;
          case 'image':
            return <ImageBlock key={i} id={b.id} alt={b.alt} onOpen={setViewing} />;
          case 'file':
            return (
              <div key={i} className="md-file">
                <FileCard id={b.id} name={b.name} />
              </div>
            );
          case 'ul':
          case 'ol': {
            const Tag = b.t;
            const tasks = b.items.some((it) => it.checked !== null);
            return (
              <Tag key={i} className={tasks ? 'md-tasks' : undefined}>
                {b.items.map((it) => (
                  <li key={it.line} className={it.checked ? 'md-done' : undefined}>
                    {it.checked !== null && (
                      <input
                        type="checkbox"
                        checked={it.checked}
                        disabled={!onToggleTask}
                        aria-label="Marcar tarea"
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => onToggleTask?.(it.line)}
                      />
                    )}
                    <span>{inline(it.c)}</span>
                  </li>
                ))}
              </Tag>
            );
          }
        }
      })}
      {viewing && <Lightbox images={collectImages(blocks)} startId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// ---------- Editing ----------

interface EditorProps {
  value: string;
  onChange: (v: string) => void;
  groupId: Id;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  minRows?: number;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRef?: Ref<HTMLTextAreaElement>;
  className?: string;
  /** Reports how many images are still uploading. */
  onUploadingChange?: (count: number) => void;
}

/** Textarea que crece con su contenido. */
function AutoTextarea({
  value,
  rows,
  setRef,
  ...rest
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & { value: string; setRef: (el: HTMLTextAreaElement | null) => void }) {
  const el = useRef<HTMLTextAreaElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: se vuelve a medir la altura cada vez que cambia el texto o las filas mínimas.
  useLayoutEffect(() => {
    const t = el.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [value, rows]);
  return (
    <textarea
      {...rest}
      ref={(t) => {
        el.current = t;
        setRef(t);
      }}
      rows={rows}
      value={value}
    />
  );
}

const ACCEPT = [...IMAGE_TYPES, ...FILE_EXTENSIONS.map((e) => `.${e}`)].join(',');

/**
 * Editor de Markdown por bloques. El texto se escribe en cajas normales; las imágenes y los
 * archivos se muestran como bloques visuales (nunca su código `![..](img:..)`), se amplían con un
 * clic y se quitan con la ×. Pegar, arrastrar o «Adjuntar» sube imágenes y archivos.
 */
export function MarkdownEditor({
  value,
  onChange,
  groupId,
  label,
  placeholder,
  autoFocus,
  minRows = 4,
  onKeyDown,
  textareaRef,
  className,
  onUploadingChange,
}: EditorProps) {
  const latest = useRef(value);
  latest.current = value;
  const areas = useRef<(HTMLTextAreaElement | null)[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [viewing, setViewing] = useState<Id | null>(null);

  const segments = editableSegments(value);
  const onlyText = segments.length === 1;
  const lastText = segments.length - 1; // siempre es texto (editableSegments lo garantiza)
  /** Última caja de texto usada y su cursor: ahí actúan la barra de formato y las subidas. */
  const active = useRef<{ index: number; caret: number } | null>(null);
  const images: LightboxImage[] = segments.flatMap((s) => (s.kind === 'image' ? [{ id: s.id, alt: s.alt }] : []));

  useEffect(() => {
    if (autoFocus) areas.current[0]?.focus();
  }, [autoFocus]);

  useEffect(() => onUploadingChange?.(uploading), [uploading, onUploadingChange]);

  const setText = useCallback(
    (index: number, text: string) => {
      const segs = editableSegments(latest.current);
      const s = segs[index];
      if (s?.kind !== 'text') return;
      // Un hueco que se queda vacío no se guarda (así no se acumulan líneas en blanco).
      segs[index] = { kind: 'text', text, virtual: text === '' };
      onChange(joinSegments(segs));
    },
    [onChange],
  );

  const removeBlock = (index: number) => {
    const segs = editableSegments(latest.current);
    segs.splice(index, 1);
    onChange(joinSegments(segs));
  };

  const focusText = (index: number, caret: number | 'end') => {
    setTimeout(() => {
      const el = areas.current[index];
      if (!el) return;
      el.focus();
      const pos = caret === 'end' ? el.value.length : caret;
      el.setSelectionRange(pos, pos);
    });
  };

  const current = () => {
    const a = active.current;
    // La posición real del cursor en ese momento (el botón «Adjuntar» no le quita el foco).
    if (a && segments[a.index]?.kind === 'text') return { index: a.index, caret: areas.current[a.index]?.selectionStart ?? a.caret };
    return { index: lastText, caret: (segments[lastText] as Extract<Segment, { kind: 'text' }>).text.length };
  };

  /** Reemplaza la selección de la caja activa. */
  const replaceSelection = (make: (selected: string) => string, selectInner = false) => {
    const { index } = current();
    const el = areas.current[index];
    const text = el?.value ?? '';
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const selected = text.slice(start, end);
    const inserted = make(selected);
    setText(index, text.slice(0, start) + inserted + text.slice(end));
    const pos = selectInner && selected === '' ? start + inserted.length / 2 : start + inserted.length;
    focusText(index, pos);
  };

  const wrap = (mark: string) => replaceSelection((s) => `${mark}${s}${mark}`, true);

  /** Prefija cada línea seleccionada (o la actual) de la caja activa. */
  const prefixLines = (prefix: string) => {
    const { index } = current();
    const el = areas.current[index];
    const text = el?.value ?? '';
    const start = text.lastIndexOf('\n', (el?.selectionStart ?? 0) - 1) + 1;
    const endIdx = text.indexOf('\n', el?.selectionEnd ?? text.length);
    const end = endIdx === -1 ? text.length : endIdx;
    const block = text
      .slice(start, end)
      .split('\n')
      .map((l, i) => (prefix === '1. ' ? `${i + 1}. ${l}` : `${prefix}${l}`))
      .join('\n');
    setText(index, text.slice(0, start) + block + text.slice(end));
    focusText(index, start + block.length);
  };

  /** Sube imágenes y archivos y los inserta donde estaba el cursor, cada uno en su propia línea. */
  const insertFiles = async (files: File[]) => {
    if (!files.length) return;
    setError(null);
    const { index, caret } = current();
    let offset = globalOffset(editableSegments(latest.current), index, caret);
    setUploading((n) => n + files.length);
    for (const f of files) {
      try {
        const line = isImage(f) ? imageMarkdown(f.name, await uploadImage(groupId, f)) : fileMarkdown(f.name, await uploadFile(groupId, f));
        const { value: next, end } = insertBlockLine(latest.current, offset, line);
        latest.current = next;
        onChange(next);
        offset = end;
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const tools: [LucideIcon, string, () => void][] = [
    [Heading2, 'Título', () => prefixLines('## ')],
    [Bold, 'Negrita (Ctrl+B)', () => wrap('**')],
    [Italic, 'Cursiva (Ctrl+I)', () => wrap('*')],
    [List, 'Lista', () => prefixLines('- ')],
    [ListChecks, 'Lista de tareas', () => prefixLines('- [ ] ')],
    [Quote, 'Cita', () => prefixLines('> ')],
    [Code, 'Código', () => wrap('`')],
  ];

  const textIndexes = segments.flatMap((s, i) => (s.kind === 'text' ? [i] : []));

  return (
    <div
      className={`md-editor${dragOver ? ' md-editor-over' : ''} ${className ?? ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        const files = [...e.dataTransfer.files];
        if (!files.length) return;
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        void insertFiles(files);
      }}
    >
      <div className="md-toolbar" role="toolbar" aria-label="Formato">
        {tools.map(([Icon, title, run]) => (
          <button key={title} type="button" className="md-tool" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={run}>
            <Icon size={15} />
          </button>
        ))}
        <span className="md-tool-sep" />
        <button
          type="button"
          className="md-tool md-tool-text"
          title="Adjuntar imagen o archivo (también puedes pegar o arrastrar)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => file.current?.click()}
        >
          <Paperclip size={15} /> Adjuntar
        </button>
        <input
          ref={file}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            void insertFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        {uploading > 0 && <span className="md-uploading">Subiendo {uploading} archivo(s)…</span>}
      </div>
      <div className="md-blocks">
        {segments.map((s, i) => {
          if (s.kind === 'image') return <ImageBlock key={`b${i}`} id={s.id} alt={s.alt} onOpen={setViewing} onRemove={() => removeBlock(i)} />;
          if (s.kind === 'file')
            return (
              <div key={`b${i}`} className="md-file">
                <FileCard id={s.id} name={s.name} onRemove={() => removeBlock(i)} />
              </div>
            );
          const isFirst = textIndexes[0] === i;
          const isLast = i === lastText;
          // Los huecos entre bloques son discretos; el principal (o el último) tiene más espacio.
          const rows = onlyText ? minRows : isLast ? 2 : 1;
          return (
            <AutoTextarea
              key={`t${i}`}
              className={`md-textarea${s.text === '' && !onlyText && !isLast ? ' md-textarea-gap' : ''}`}
              value={s.text}
              rows={rows}
              aria-label={label}
              placeholder={isFirst && value === '' ? placeholder : isLast && !onlyText ? 'Continúa escribiendo…' : undefined}
              setRef={(el) => {
                areas.current[i] = el;
                if (isFirst && textareaRef) {
                  if (typeof textareaRef === 'function') textareaRef(el);
                  else (textareaRef as { current: HTMLTextAreaElement | null }).current = el;
                }
              }}
              onFocus={(e) => (active.current = { index: i, caret: e.currentTarget.selectionStart })}
              onSelect={(e) => (active.current = { index: i, caret: e.currentTarget.selectionStart })}
              onChange={(e) => {
                active.current = { index: i, caret: e.target.selectionStart };
                setText(i, e.target.value);
              }}
              onPaste={(e) => {
                const files = [...e.clipboardData.files];
                if (!files.length) return;
                e.preventDefault();
                active.current = { index: i, caret: e.currentTarget.selectionStart };
                void insertFiles(files);
              }}
              onKeyDown={(e) => {
                const el = e.currentTarget;
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                  e.preventDefault();
                  wrap('**');
                } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                  e.preventDefault();
                  wrap('*');
                } else if (e.key === 'ArrowUp' && el.selectionStart === 0 && el.selectionEnd === 0) {
                  // Saltar por encima de una imagen hacia el texto anterior.
                  const prev = [...textIndexes].reverse().find((t) => t < i);
                  if (prev !== undefined) {
                    e.preventDefault();
                    focusText(prev, 'end');
                  }
                } else if (e.key === 'ArrowDown' && el.selectionStart === el.value.length) {
                  const next = textIndexes.find((t) => t > i);
                  if (next !== undefined) {
                    e.preventDefault();
                    focusText(next, 0);
                  }
                }
                onKeyDown?.(e);
              }}
            />
          );
        })}
      </div>
      {error && <p className="error md-error">{error}</p>}
      {viewing && <Lightbox images={images} startId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

interface RichTextProps {
  value: string;
  onCommit: (v: string) => void;
  groupId: Id;
  label: string;
  placeholder: string;
  minRows?: number;
}

/** Stored rich text: rendered until clicked, then edited; saves once when editing ends. */
export function RichText({ value, onCommit, groupId, label, placeholder, minRows = 6 }: RichTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [uploading, setUploading] = useState(0);
  const [closing, setClosing] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef({ draft, value, editing, onCommit });
  latest.current = { draft, value, editing, onCommit };

  useEffect(() => {
    if (!latest.current.editing) setDraft(value);
  }, [value]);

  // Finishing waits for images still uploading, so they land in the saved text.
  useEffect(() => {
    if (!closing || uploading > 0) return;
    if (draft !== value) onCommit(draft);
    setClosing(false);
    setEditing(false);
  }, [closing, uploading, draft, value, onCommit]);

  // Saves pending edits if the component disappears (navigation, closing a panel).
  useEffect(
    () => () => {
      const l = latest.current;
      if (l.editing && l.draft !== l.value) l.onCommit(l.draft);
    },
    [],
  );

  const finish = () => setClosing(true);

  if (!editing) {
    return (
      <div
        className={`rich${value.trim() ? '' : ' rich-empty'}`}
        role="button"
        tabIndex={0}
        aria-label={`${label}: editar`}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a, input, button')) return;
          setDraft(value);
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target === e.currentTarget) {
            e.preventDefault();
            setDraft(value);
            setEditing(true);
          }
        }}
      >
        {value.trim() ? (
          <Markdown source={value} onToggleTask={(line) => onCommit(toggleTask(value, line))} />
        ) : (
          <span className="rich-placeholder">{placeholder}</span>
        )}
      </div>
    );
  }

  return (
    <div
      ref={container}
      className="rich-editing"
      onBlur={() => {
        // Checked after the focus settles; switching windows or opening the file picker is not leaving.
        setTimeout(() => {
          // El visor de imágenes no cuenta como salir del editor.
          if (document.querySelector('dialog.lightbox[open]')) return;
          if (document.hasFocus() && !container.current?.contains(document.activeElement)) finish();
        }, 0);
      }}
    >
      <MarkdownEditor
        value={draft}
        onChange={setDraft}
        onUploadingChange={setUploading}
        groupId={groupId}
        label={label}
        placeholder={placeholder}
        minRows={minRows}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            e.stopPropagation();
            finish();
          }
        }}
      />
      <div className="rich-actions">
        <span className="hint">Pega o arrastra imágenes y archivos · Ctrl+Enter para terminar</span>
        <button type="button" className="btn btn-primary btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={finish}>
          Listo
        </button>
      </div>
    </div>
  );
}
