import { CircleUserRound, Tag, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PRIORITIES } from '../../shared/logic';
import { canSeeProject } from '../../shared/projectAccess';
import type { GroupData, Id, Priority, Project } from '../../shared/types';
import { useStore } from '../lib/store';
import { Avatar, AvatarStack, LabelChip, Picker, PriorityIcon, StateDot, TriggerText } from './ui';

export function PriorityPicker({ value, onChange, compact }: { value: Priority; onChange: (p: Priority) => void; compact?: boolean }) {
  const { t } = useTranslation(['components', 'common']);
  return (
    <Picker
      label={t(($) => $.priority.label)}
      value={value}
      onChange={(v) => onChange(v as Priority)}
      options={PRIORITIES.map((p) => ({ value: p, label: t(($) => $.common.priority[p]), icon: <PriorityIcon priority={p} /> }))}
      trigger={
        compact ? (
          <PriorityIcon priority={value} />
        ) : (
          <TriggerText>
            <PriorityIcon priority={value} /> {t(($) => $.common.priority[value])}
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
  kind = 'assignee',
}: {
  group: GroupData;
  value: Id | null;
  onChange: (id: Id | null) => void;
  compact?: boolean;
  /** Dentro de un proyecto solo se asigna a quien lo ve (lead, miembros, quien lo creó y administradores). */
  project?: Pick<Project, 'assigneeId' | 'createdBy' | 'memberIds'>;
  /** Qué se elige: el responsable de una tarea o el lead de un proyecto (cambian los textos). */
  kind?: 'assignee' | 'lead';
}) {
  const { t } = useTranslation(['components', 'common']);
  const label = kind === 'lead' ? t(($) => $.assignee.lead) : t(($) => $.assignee.assignee);
  const nobody = kind === 'lead' ? t(($) => $.assignee.noLead) : t(($) => $.common.unassigned);
  const { peopleOf, user } = useStore();
  const current = user(value);
  const people = peopleOf(group).filter((u) => !project || canSeeProject(project, { id: u.id, isAdmin: u.isAdmin }));
  return (
    <Picker
      label={label}
      value={value ?? ''}
      onChange={(v) => onChange((v as string) || null)}
      options={[
        { value: '', label: nobody, icon: <CircleUserRound size={16} className="muted" /> },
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
            {current?.name ?? nobody}
          </TriggerText>
        )
      }
    />
  );
}

/** Miembros de un proyecto: personas del grupo, sin el lead (que ya lo ve por ser lead). */
export function MembersPicker({ group, value, onChange, leadId }: { group: GroupData; value: Id[]; onChange: (ids: Id[]) => void; leadId: Id | null }) {
  const { t } = useTranslation('components');
  const { peopleOf } = useStore();
  const people = peopleOf(group).filter((u) => u.id !== leadId);
  const chosen = people.filter((u) => value.includes(u.id));
  return (
    <Picker
      label={t(($) => $.members.label)}
      multiple
      value={value.filter((id) => id !== leadId)}
      onChange={(v) => onChange(v as Id[])}
      options={people.map((u) => ({ value: u.id, label: u.name, icon: <Avatar user={u} size={18} /> }))}
      trigger={
        <TriggerText>
          {chosen.length ? <AvatarStack users={chosen} max={5} /> : <Users size={14} className="muted" />}
          {chosen.length ? t(($) => $.members.count, { count: chosen.length }) : t(($) => $.members.add)}
        </TriggerText>
      }
    />
  );
}

export function LabelPicker({ group, value, onChange }: { group: GroupData; value: Id[]; onChange: (ids: Id[]) => void }) {
  const { t } = useTranslation('components');
  const labels = group.workspace.labels;
  const chosen = labels.filter((l) => value.includes(l.id));
  return (
    <Picker
      label={t(($) => $.labels.label)}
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
            <Tag size={14} className="muted" /> {t(($) => $.labels.add)}
          </TriggerText>
        )
      }
    />
  );
}

export function StatePicker({ group, value, onChange }: { group: GroupData; value: Id; onChange: (id: Id) => void }) {
  const { t } = useTranslation('components');
  const state = group.workspace.states.find((s) => s.id === value);
  return (
    <Picker
      label={t(($) => $.state.label)}
      value={value}
      onChange={(v) => onChange(v as Id)}
      options={group.workspace.states.map((s) => ({ value: s.id, label: s.name, icon: <StateDot color={s.color} /> }))}
      trigger={
        <TriggerText>
          <StateDot color={state?.color} /> {state?.name ?? t(($) => $.state.none)}
        </TriggerText>
      }
    />
  );
}
