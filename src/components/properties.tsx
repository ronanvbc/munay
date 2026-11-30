import { CircleUserRound, Tag, Users } from 'lucide-react';
import { PRIORITIES, PRIORITY_LABEL } from '../../shared/logic';
import { canSeeProject } from '../../shared/projectAccess';
import type { GroupData, Id, Priority, Project } from '../../shared/types';
import { useStore } from '../lib/store';
import { Avatar, AvatarStack, LabelChip, Picker, PriorityIcon, StateDot, TriggerText } from './ui';

export function PriorityPicker({ value, onChange, compact }: { value: Priority; onChange: (p: Priority) => void; compact?: boolean }) {
  return (
    <Picker
      label="Prioridad"
      value={value}
      onChange={(v) => onChange(v as Priority)}
      options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], icon: <PriorityIcon priority={p} /> }))}
      trigger={
        compact ? (
          <PriorityIcon priority={value} />
        ) : (
          <TriggerText>
            <PriorityIcon priority={value} /> {PRIORITY_LABEL[value]}
          </TriggerText>
        )
      }
    />
  );
}

export function AssigneePicker({
  group,
  value,
  onChange,
  compact,
  project,
  label = 'Responsable',
}: {
  group: GroupData;
  value: Id | null;
  onChange: (id: Id | null) => void;
  compact?: boolean;
  /** Dentro de un proyecto solo se asigna a quien lo ve (lead, miembros, quien lo creó y administradores). */
  project?: Pick<Project, 'assigneeId' | 'createdBy' | 'memberIds'>;
  label?: string;
}) {
  const { peopleOf, user } = useStore();
  const current = user(value);
  const people = peopleOf(group).filter((u) => !project || canSeeProject(project, { id: u.id, isAdmin: u.isAdmin }));
  return (
    <Picker
      label={label}
      value={value ?? ''}
      onChange={(v) => onChange((v as string) || null)}
      options={[
        { value: '', label: `Sin ${label.toLowerCase()}`, icon: <CircleUserRound size={16} className="muted" /> },
        ...people.map((u) => ({ value: u.id, label: u.name, icon: <Avatar user={u} size={18} /> })),
      ]}
      trigger={
        compact ? (
          current ? (
            <Avatar user={current} size={20} />
          ) : (
            <CircleUserRound size={18} className="muted" />
          )
        ) : (
          <TriggerText>
            {current ? <Avatar user={current} size={18} /> : <CircleUserRound size={16} className="muted" />}
            {current?.name ?? `Sin ${label.toLowerCase()}`}
          </TriggerText>
        )
      }
    />
  );
}

/** Miembros de un proyecto: personas del grupo, sin el lead (que ya lo ve por ser lead). */
export function MembersPicker({ group, value, onChange, leadId }: { group: GroupData; value: Id[]; onChange: (ids: Id[]) => void; leadId: Id | null }) {
  const { peopleOf } = useStore();
  const people = peopleOf(group).filter((u) => u.id !== leadId);
  const chosen = people.filter((u) => value.includes(u.id));
  return (
    <Picker
      label="Miembros"
      multiple
      value={value.filter((id) => id !== leadId)}
      onChange={(v) => onChange(v as Id[])}
      options={people.map((u) => ({ value: u.id, label: u.name, icon: <Avatar user={u} size={18} /> }))}
      trigger={
        <TriggerText>
          {chosen.length ? <AvatarStack users={chosen} max={5} /> : <Users size={14} className="muted" />}
          {chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'miembro' : 'miembros'}` : 'Añadir miembros'}
        </TriggerText>
      }
    />
  );
}

export function LabelPicker({ group, value, onChange }: { group: GroupData; value: Id[]; onChange: (ids: Id[]) => void }) {
  const labels = group.workspace.labels;
  const chosen = labels.filter((l) => value.includes(l.id));
  return (
    <Picker
      label="Etiquetas"
      multiple
      value={value}
      onChange={(v) => onChange(v as Id[])}
      options={labels.map((l) => ({ value: l.id, label: l.name, icon: <span className="dot" style={{ background: l.color }} /> }))}
      trigger={
        chosen.length ? (
          <span className="label-row">
            {chosen.map((l) => (
              <LabelChip key={l.id} label={l} />
            ))}
          </span>
        ) : (
          <TriggerText>
            <Tag size={14} className="muted" /> Añadir etiqueta
          </TriggerText>
        )
      }
    />
  );
}

export function StatePicker({ group, value, onChange }: { group: GroupData; value: Id; onChange: (id: Id) => void }) {
  const state = group.workspace.states.find((s) => s.id === value);
  return (
    <Picker
      label="Estado"
      value={value}
      onChange={(v) => onChange(v as Id)}
      options={group.workspace.states.map((s) => ({ value: s.id, label: s.name, icon: <StateDot color={s.color} /> }))}
      trigger={
        <TriggerText>
          <StateDot color={state?.color} /> {state?.name ?? 'Sin estado'}
        </TriggerText>
      }
    />
  );
}
