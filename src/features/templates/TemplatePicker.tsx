import { FileText } from 'lucide-react';
import type { GroupData, Id, Template } from '../../../shared/types';
import { Picker, TriggerText } from '../../components/ui';

/** Dropdown of the group's templates of one kind, plus "sin plantilla". */
export function TemplatePicker({
  group,
  kind,
  value,
  onChange,
}: {
  group: GroupData;
  kind: Template['kind'];
  value: Id | null;
  onChange: (t: Template | null) => void;
}) {
  const templates = group.workspace.templates.filter((t) => t.kind === kind);
  const current = templates.find((t) => t.id === value);
  return (
    <Picker
      label="Plantilla"
      value={value ?? ''}
      onChange={(v) => onChange(templates.find((t) => t.id === v) ?? null)}
      placeholder="Buscar plantilla…"
      restoreFocus={false}
      options={[
        { value: '', label: 'Sin plantilla', icon: <FileText size={15} className="muted" /> },
        ...templates.map((t) => ({ value: t.id, label: t.summary ? `${t.name} — ${t.summary}` : t.name, icon: <FileText size={15} /> })),
      ]}
      className="chip-trigger"
      trigger={
        <TriggerText>
          <FileText size={14} /> {current ? current.name : 'Plantilla'}
        </TriggerText>
      }
    />
  );
}
