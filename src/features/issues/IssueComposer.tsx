import { ChevronRight, FolderKanban } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ISSUE_STATUS_LABEL, ISSUE_STATUSES } from '../../../shared/logic';
import type { GroupData, Id, IssueStatus, Priority, Template } from '../../../shared/types';
import { newId } from '../../lib/format';
import { GroupBadge } from '../../components/GroupBadge';
import { navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import { StatusIcon } from './StatusIcon';
import { AssigneePicker, LabelPicker, PriorityPicker } from '../../components/properties';
import { MarkdownEditor } from '../../components/content/RichText';
import { TemplatePicker } from '../templates/TemplatePicker';
import { Picker, TriggerText } from '../../components/ui';

interface Props {
  group: GroupData;
  projectId?: Id;
  onClose: () => void;
}

/** "Nuevo issue" composer: template, title, rich description with images and every property at once. */
export function IssueComposer({ group, projectId, onClose }: Props) {
  const { dispatch } = useStore();
  const projects = group.workspace.projects;
  const [pid, setPid] = useState(projectId ?? projects[0]?.id ?? '');
  const [template, setTemplate] = useState<Template | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<IssueStatus>('abierto');
  const [priority, setPriority] = useState<Priority>('media');
  const [assigneeId, setAssigneeId] = useState<Id | null>(null);
  const [labelIds, setLabelIds] = useState<Id[]>([]);
  const [createMore, setCreateMore] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [created, setCreated] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const project = projects.find((p) => p.id === pid);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    titleInput.current?.focus();
  }, []);

  const applyTemplate = (t: Template | null) => {
    setTemplate(t);
    if (!t) return;
    if (t.title && (!title.trim() || title === template?.title)) setTitle(t.title);
    setDescription(t.description);
    setPriority(t.priority === 'ninguna' ? priority : t.priority);
    setLabelIds(t.labelIds.filter((id) => group.workspace.labels.some((l) => l.id === id)));
    // After the template list closes, continue typing at the end of the title.
    setTimeout(() => {
      const el = titleInput.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }, 0);
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || !project || uploading > 0) return;
    const id = newId();
    dispatch(group.id, {
      type: 'issue/add',
      projectId: project.id,
      id,
      title,
      description,
      status,
      priority,
      assigneeId,
      labelIds,
      templateName: template?.name ?? null,
    });
    if (createMore) {
      setTitle(template?.title ?? '');
      setDescription(template?.description ?? '');
      setCreated((n) => n + 1);
      titleInput.current?.focus();
      return;
    }
    onClose();
    navigate({ page: 'issue', groupId: group.id, projectId: project.id, issueId: id });
  };

  return (
    <dialog
      ref={dialog}
      className="composer-dialog"
      aria-label="Nuevo issue"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === dialog.current && onClose()}
    >
      <form
        className="composer-form"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
        }}
      >
        <header className="composer-head">
          <span className="composer-crumb">
            <GroupBadge group={group} size={16} /> {group.name}
          </span>
          <ChevronRight size={14} className="muted" />
          <Picker
            label="Proyecto"
            value={pid}
            onChange={(v) => setPid(v as Id)}
            options={projects.map((p) => ({ value: p.id, label: p.name, icon: <FolderKanban size={15} /> }))}
            placeholder="Buscar proyecto…"
            trigger={
              <TriggerText>
                <FolderKanban size={14} /> {project?.name ?? 'Elige un proyecto'}
              </TriggerText>
            }
          />
          <ChevronRight size={14} className="muted" />
          <span className="composer-crumb-current">Nuevo issue</span>
          <span className="composer-spacer" />
          <TemplatePicker group={group} kind="issue" value={template?.id ?? null} onChange={applyTemplate} />
          <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="composer-body">
          <input
            ref={titleInput}
            className="composer-title"
            value={title}
            placeholder="Título del issue"
            aria-label="Título del issue"
            onChange={(e) => setTitle(e.target.value)}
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
            label="Descripción del issue"
            placeholder="Añade una descripción… Pega capturas de pantalla o arrástralas aquí."
            minRows={6}
          />
        </div>

        <div className="composer-props">
          <Picker
            label="Estado"
            value={status}
            onChange={(v) => setStatus(v as IssueStatus)}
            options={ISSUE_STATUSES.map((s) => ({ value: s, label: ISSUE_STATUS_LABEL[s], icon: <StatusIcon status={s} /> }))}
            className="chip-trigger"
            trigger={
              <TriggerText>
                <StatusIcon status={status} /> {ISSUE_STATUS_LABEL[status]}
              </TriggerText>
            }
          />
          <span className="chip-trigger-wrap">
            <PriorityPicker value={priority} onChange={setPriority} />
          </span>
          <span className="chip-trigger-wrap">
            <AssigneePicker group={group} project={project} value={assigneeId} onChange={setAssigneeId} />
          </span>
          <span className="chip-trigger-wrap">
            <LabelPicker group={group} value={labelIds} onChange={setLabelIds} />
          </span>
        </div>

        <footer className="composer-foot">
          {created > 0 && <span className="success">{created} issue(s) creado(s)</span>}
          {!project && <span className="error">Crea primero un proyecto en este grupo.</span>}
          <span className="composer-spacer" />
          <label className="switch">
            <input type="checkbox" checked={createMore} onChange={(e) => setCreateMore(e.target.checked)} />
            <span className="switch-track" aria-hidden />
            Crear otro
          </label>
          <button type="submit" className="btn btn-primary" disabled={!title.trim() || !project || uploading > 0}>
            {uploading > 0 ? 'Subiendo imágenes…' : 'Crear issue'} <kbd className="kbd-on-primary">Ctrl ↵</kbd>
          </button>
        </footer>
      </form>
    </dialog>
  );
}
