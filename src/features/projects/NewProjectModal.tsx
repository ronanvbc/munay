import { ArrowRight, CalendarDays, CheckSquare, ChevronRight, CircleDot, LayoutPanelTop } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Id, Priority, Template } from '../../../shared/types';
import { newId } from '../../lib/format';
import { GroupBadge } from '../../components/GroupBadge';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { AssigneePicker, LabelPicker, MembersPicker, PriorityPicker, StatePicker } from '../../components/properties';
import { MarkdownEditor } from '../../components/content/RichText';
import { TemplatePicker } from '../templates/TemplatePicker';
import { Picker, TriggerText } from '../../components/ui';

/**
 * "Nuevo proyecto" composer with templates, rich description and properties.
 * `stateName`: estado inicial por nombre (el «+» de una columna del tablero con varios grupos);
 * si el grupo elegido no lo tiene, se usa su primer estado.
 */
export function NewProjectModal({ onClose, groupId, stateName }: { onClose: () => void; groupId?: Id; stateName?: string }) {
  const { t } = useTranslation(['projects', 'common']);
  const { data, dispatch, me } = useStore();
  const [gid, setGid] = useState(groupId ?? data.groups[0]?.id ?? '');
  const group = data.groups.find((g) => g.id === gid);
  const [template, setTemplate] = useState<Template | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const initialState = (g: typeof group) =>
    (stateName && g?.workspace.states.find((s) => s.name.trim().toLocaleLowerCase('es') === stateName.trim().toLocaleLowerCase('es'))?.id) ||
    (g?.workspace.states[0]?.id ?? '');
  const [stateId, setStateId] = useState(() => initialState(group));
  const [priority, setPriority] = useState<Priority>('ninguna');
  // Quien crea el proyecto es su lead por defecto; los miembros lo verán también (nadie más del grupo).
  const [assigneeId, setAssigneeId] = useState<Id | null>(me.id);
  const [memberIds, setMemberIds] = useState<Id[]>([]);
  const [labelIds, setLabelIds] = useState<Id[]>([]);
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const datesOk = !startDate || !targetDate || startDate <= targetDate;
  const [uploading, setUploading] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    nameInput.current?.focus();
  }, []);

  const switchGroup = (id: Id) => {
    const next = data.groups.find((g) => g.id === id);
    setGid(id);
    setStateId(initialState(next));
    setTemplate(null);
    setLabelIds([]);
    setAssigneeId(me.id);
    setMemberIds([]);
  };

  const applyTemplate = (t: Template | null) => {
    setTemplate(t);
    if (!t) return;
    setDescription(t.description);
    setPriority(t.priority);
    setLabelIds(t.labelIds);
    setTimeout(() => nameInput.current?.focus(), 0);
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || !group || !stateId || uploading > 0 || !datesOk) return;
    const id = newId();
    dispatch(group.id, {
      type: 'project/create',
      id,
      name,
      stateId,
      description,
      priority,
      assigneeId,
      memberIds,
      labelIds,
      startDate: startDate || null,
      targetDate: targetDate || null,
      templateId: template?.id ?? null,
    });
    onClose();
    navigate({ page: 'proyecto', groupId: group.id, projectId: id });
  };

  return (
    <dialog
      ref={dialog}
      className="composer-dialog"
      aria-label={t(($) => $.newProject.title)}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === dialog.current && onClose()}
    >
      {!group ? (
        <div className="composer-form">
          <p className="composer-body muted">{t(($) => $.newProject.noGroup)}</p>
        </div>
      ) : (
        <form
          className="composer-form"
          onSubmit={submit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
          }}
        >
          <header className="composer-head">
            <Picker
              label={t(($) => $.newProject.group)}
              value={gid}
              onChange={(v) => switchGroup(v as Id)}
              options={data.groups.map((g) => ({ value: g.id, label: g.name, icon: <GroupBadge group={g} size={16} /> }))}
              trigger={
                <TriggerText>
                  <GroupBadge group={group} size={16} /> {group.name}
                </TriggerText>
              }
            />
            <ChevronRight size={14} className="muted" />
            <span className="composer-crumb-current">{t(($) => $.newProject.title)}</span>
            <span className="composer-spacer" />
            <TemplatePicker group={group} kind="project" value={template?.id ?? null} onChange={applyTemplate} />
            <button type="button" className="icon-btn" aria-label={t(($) => $.common.actions.close)} onClick={onClose}>
              ×
            </button>
          </header>

          <div className="composer-body">
            <input
              ref={nameInput}
              className="composer-title"
              value={name}
              placeholder={t(($) => $.newProject.name)}
              aria-label={t(($) => $.newProject.name)}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) e.preventDefault();
              }}
            />
            <MarkdownEditor
              className="composer-editor"
              value={description}
              onChange={setDescription}
              onUploadingChange={setUploading}
              groupId={group.id}
              label={t(($) => $.newProject.description)}
              placeholder={t(($) => $.newProject.descriptionPlaceholder)}
              minRows={5}
            />
            {template && (template.activities.length > 0 || template.issues.length > 0 || template.sections.length > 0) && (
              <div className="template-preview">
                <strong>{t(($) => $.newProject.templateCreates, { template: template.name })}</strong>
                <div className="template-preview-cols">
                  {template.activities.length > 0 && (
                    <div>
                      <span className="muted">
                        <CheckSquare size={13} /> {t(($) => $.newProject.activities, { count: template.activities.length })}
                      </span>
                      <ul>
                        {template.activities.slice(0, 6).map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {template.issues.length > 0 && (
                    <div>
                      <span className="muted">
                        <CircleDot size={13} /> {t(($) => $.newProject.issues, { count: template.issues.length })}
                      </span>
                      <ul>
                        {template.issues.slice(0, 6).map((i) => (
                          <li key={i.title}>{i.title}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {template.sections.length > 0 && (
                    <div>
                      <span className="muted">
                        <LayoutPanelTop size={13} /> {t(($) => $.newProject.sections, { count: template.sections.length })}
                      </span>
                      <ul>
                        {template.sections.map((s) => (
                          <li key={s.label}>{s.label}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="composer-props">
            <span className="chip-trigger-wrap">
              <StatePicker group={group} value={stateId} onChange={setStateId} />
            </span>
            <span className="chip-trigger-wrap">
              <PriorityPicker value={priority} onChange={setPriority} />
            </span>
            <span className="chip-trigger-wrap">
              <AssigneePicker group={group} kind="lead" value={assigneeId} onChange={setAssigneeId} />
            </span>
            <span className="chip-trigger-wrap">
              <MembersPicker group={group} leadId={assigneeId} value={memberIds} onChange={setMemberIds} />
            </span>
            <span className="chip-trigger-wrap">
              <LabelPicker group={group} value={labelIds} onChange={setLabelIds} />
            </span>
            {/* Fechas opcionales: el calendario no deja elegir un fin anterior al inicio. */}
            <span className={`date-chip${startDate || targetDate ? ' date-chip-on' : ''}${datesOk ? '' : ' date-chip-error'}`}>
              <CalendarDays size={14} aria-hidden />
              <input
                type="date"
                value={startDate}
                max={targetDate || undefined}
                aria-label={t(($) => $.newProject.startDate)}
                title={t(($) => $.newProject.startDate)}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <ArrowRight size={12} className="muted" aria-hidden />
              <input
                type="date"
                value={targetDate}
                min={startDate || undefined}
                aria-label={t(($) => $.newProject.endDate)}
                title={t(($) => $.newProject.endDate)}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </span>
            {!datesOk && <span className="date-chip-msg">{t(($) => $.newProject.datesInvalid)}</span>}
          </div>

          <footer className="composer-foot">
            <span className="hint">{t(($) => $.newProject.hint)}</span>
            <span className="composer-spacer" />
            <button type="button" className="btn" onClick={onClose}>
              {t(($) => $.common.actions.cancel)}
            </button>
            <button type="submit" className="btn btn-primary" disabled={!name.trim() || uploading > 0 || !datesOk}>
              {uploading > 0 ? t(($) => $.newProject.uploading) : t(($) => $.newProject.create)}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
