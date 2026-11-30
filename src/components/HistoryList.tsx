import { useMemo, useState } from 'react';
import type { HistoryEntry } from '../../shared/types';
import { formatDateTime, formatRelative } from '../lib/format';
import { Avatar } from './ui';

const PAGE = 100;

export function HistoryList({ entries, showProject }: { entries: HistoryEntry[]; showProject?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const sorted = useMemo(() => [...entries].sort((a, b) => b.at - a.at), [entries]);

  if (!sorted.length) return <p className="empty">Aún no hay actividad registrada.</p>;
  return (
    <>
      <ol className="history">
        {sorted.slice(0, shown).map((h) => (
          <li key={h.id} className="history-item">
            <Avatar name={h.actorName ?? 'Sistema'} size={22} />
            <div className="history-body">
              <div>
                <strong>{h.actorName ?? 'Sistema'}</strong> <span className="history-action">{h.action.toLowerCase()}</span>
                {showProject && <span className="history-project"> · {h.projectName ?? 'Grupo'}</span>}
              </div>
              {h.detail && <p>{h.detail}</p>}
            </div>
            <time dateTime={new Date(h.at).toISOString()} title={formatDateTime(h.at)}>
              {formatRelative(h.at)}
            </time>
          </li>
        ))}
      </ol>
      {sorted.length > shown && (
        <button type="button" className="btn btn-ghost" onClick={() => setShown(shown + PAGE)}>
          Mostrar más ({sorted.length - shown} restantes)
        </button>
      )}
    </>
  );
}
