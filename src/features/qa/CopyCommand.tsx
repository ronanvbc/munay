import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** El comando en una caja con «Copiar». Si el navegador no deja copiar, se selecciona para copiarlo a mano. */
export function CopyCommand({ command, block = false }: { command: string; block?: boolean }) {
  const { t } = useTranslation('qa');
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setState('copied');
      window.setTimeout(() => setState('idle'), 1800);
    } catch {
      setState('failed');
    }
  };
  return (
    <>
      <div className={`qa-command${block ? ' qa-command-block' : ''}`}>
        {block ? <pre>{command}</pre> : <code>{command}</code>}
        <button type="button" className="btn btn-sm" onClick={() => void copy()}>
          {state === 'copied' ? <Check size={14} /> : <Copy size={14} />} {state === 'copied' ? t(($) => $.clone.copied) : t(($) => $.clone.copy)}
        </button>
      </div>
      {state === 'failed' && <p className="error">{t(($) => $.clone.copyFailed)}</p>}
    </>
  );
}
