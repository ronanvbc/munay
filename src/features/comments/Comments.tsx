import { ImagePlus, SmilePlus, Trash2 } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { extractMentions, REACTIONS } from '../../../shared/logic';
import { can } from '../../../shared/permissions';
import type { Comment, Id, Project, User } from '../../../shared/types';
import { errorMessage } from '../../lib/api';
import { formatDateTime, formatRelative, fold, newId } from '../../lib/format';
import { useGroup, useStore } from '../../lib/store';
import { imageFiles, imageMarkdown, uploadImage } from '../../lib/upload';
import { Markdown } from '../../components/content/RichText';
import { Avatar, Popover } from '../../components/ui';

export function Comments({ project, issueId }: { project: Project; issueId: Id | null }) {
  const { group, dispatch } = useGroup();
  const { peopleOf } = useStore();
  const people = peopleOf(group);
  const comments = project.comments.filter((c) => c.issueId === issueId);

  return (
    <section className="comments" aria-label="Comentarios">
      {comments.length > 0 && (
        <ol className="comment-list">
          {comments.map((c) => (
            <CommentItem key={c.id} projectId={project.id} comment={c} people={people} />
          ))}
        </ol>
      )}
      <Composer
        people={people}
        onSubmit={(body) => dispatch({ type: 'comment/add', projectId: project.id, id: newId(), issueId, body, mentions: extractMentions(body, people) })}
      />
    </section>
  );
}

/** Comment text as Markdown, with embedded images and highlighted @mentions. */
function Body({ text, people }: { text: string; people: User[] }) {
  return (
    <div className="comment-body">
      <Markdown source={text} people={people} />
    </div>
  );
}

function CommentItem({ projectId, comment, people }: { projectId: Id; comment: Comment; people: User[] }) {
  const { dispatch } = useGroup();
  const { me, user } = useStore();
  const [picking, setPicking] = useState(false);
  const reactButton = useRef<HTMLButtonElement>(null);
  const author = user(comment.authorId);
  const react = (emoji: string) => dispatch({ type: 'comment/react', projectId, commentId: comment.id, emoji });

  return (
    <li className="comment">
      <Avatar user={author} name={comment.authorName} size={26} />
      <div className="comment-main">
        <div className="comment-head">
          <strong>{author?.name ?? comment.authorName}</strong>
          <time title={formatDateTime(comment.createdAt)}>{formatRelative(comment.createdAt)}</time>
          {can(me, 'comment.delete', { ownerId: comment.authorId }) && (
            <button
              type="button"
              className="icon-btn icon-btn-sm comment-delete"
              aria-label="Eliminar comentario"
              onClick={() => confirm('¿Eliminar este comentario?') && dispatch({ type: 'comment/delete', projectId, commentId: comment.id })}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
        <Body text={comment.body} people={people} />
        <div className="reactions">
          {Object.entries(comment.reactions).map(([emoji, users]) => (
            <button
              key={emoji}
              type="button"
              className={`reaction${users.includes(me.id) ? ' reaction-on' : ''}`}
              title={users.map((id) => user(id)?.name ?? 'Alguien').join(', ')}
              aria-pressed={users.includes(me.id)}
              onClick={() => react(emoji)}
            >
              {emoji} {users.length}
            </button>
          ))}
          <button ref={reactButton} type="button" className="reaction reaction-add" aria-label="Añadir reacción" onClick={() => setPicking(!picking)}>
            <SmilePlus size={14} />
          </button>
          {picking && (
            <Popover anchor={reactButton.current} onClose={() => setPicking(false)}>
              <div className="emoji-row">
                {REACTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    className="emoji-btn"
                    aria-label={`Reaccionar con ${e}`}
                    onClick={() => {
                      react(e);
                      setPicking(false);
                    }}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </Popover>
          )}
        </div>
      </div>
    </li>
  );
}

function Composer({ people, onSubmit }: { people: User[]; onSubmit: (body: string) => void }) {
  const { me } = useStore();
  const { group } = useGroup();
  const [body, setBody] = useState('');
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const latest = useRef(body);
  latest.current = body;

  /** Uploads images and appends them to the comment being written. */
  const addImages = async (files: File[]) => {
    if (!files.length) return;
    setError(null);
    setUploading((n) => n + files.length);
    for (const f of files) {
      try {
        const id = await uploadImage(group.id, f);
        const current = latest.current;
        setBody(`${current}${current && !current.endsWith('\n') ? '\n' : ''}${imageMarkdown(f.name, id)}\n`);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setUploading((n) => n - 1);
      }
    }
    area.current?.focus();
  };
  const suggestions = query === null ? [] : people.filter((u) => fold(u.username).startsWith(fold(query)) || fold(u.name).includes(fold(query))).slice(0, 6);

  const detect = (text: string, caret: number) => {
    const m = /(?:^|\s)@([\p{L}\p{N}._-]*)$/u.exec(text.slice(0, caret));
    setQuery(m ? m[1] : null);
    setActive(0);
  };

  const insert = (u: User) => {
    const el = area.current;
    const caret = el?.selectionStart ?? body.length;
    const start = body.slice(0, caret).lastIndexOf('@');
    const next = `${body.slice(0, start)}@${u.username} ${body.slice(caret)}`;
    setBody(next);
    setQuery(null);
    setTimeout(() => {
      el?.focus();
      const pos = start + u.username.length + 2;
      el?.setSelectionRange(pos, pos);
    });
  };

  const submit = () => {
    if (!body.trim() || uploading > 0) return;
    onSubmit(body);
    setBody('');
    setQuery(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insert(suggestions[active]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setQuery(null);
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="composer">
      <Avatar user={me} size={26} />
      <div className="composer-box">
        <textarea
          ref={area}
          value={body}
          rows={2}
          placeholder="Escribe un comentario… usa @ para mencionar"
          aria-label="Nuevo comentario"
          onChange={(e) => {
            setBody(e.target.value);
            detect(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const files = imageFiles(e.clipboardData.files);
            if (!files.length) return;
            e.preventDefault();
            void addImages(files);
          }}
          onDrop={(e) => {
            const files = imageFiles(e.dataTransfer.files);
            if (!files.length) return;
            e.preventDefault();
            void addImages(files);
          }}
        />
        {suggestions.length > 0 && (
          <ul className="mention-list" role="listbox" aria-label="Personas">
            {suggestions.map((u, i) => (
              <li key={u.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  className={`popover-item${i === active ? ' popover-item-active' : ''}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insert(u);
                  }}
                >
                  <Avatar user={u} size={18} /> {u.name} <span className="muted">@{u.username}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="composer-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileInput.current?.click()} title="Adjuntar imagen">
            <ImagePlus size={14} /> Imagen
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void addImages(imageFiles(e.target.files));
              e.target.value = '';
            }}
          />
          {uploading > 0 && <span className="hint">Subiendo {uploading}…</span>}
          {error && <span className="error">{error}</span>}
          <span className="composer-spacer" />
          <span className="hint">Ctrl + Enter para enviar</span>
          <button type="button" className="btn btn-primary btn-sm" disabled={!body.trim() || uploading > 0} onClick={submit}>
            Comentar
          </button>
        </div>
      </div>
    </div>
  );
}
