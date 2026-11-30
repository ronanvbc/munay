import { CircleDot, FileText, FolderKanban, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { PALETTE } from '../../../shared/logic';
import type { Priority, Template } from '../../../shared/types';
import { newId } from '../../lib/format';
import { useGroup } from '../../lib/store';
import { Modal } from '../../components/Modal';
import { LabelPicker, PriorityPicker } from '../../components/properties';
import { MarkdownEditor } from '../../components/content/RichText';

export function TemplatesPanel({ onClose }: { onClose: () => void }) {
  const { group, ws, dispatch } = useGroup();
  const [editing, setEditing] = useState<Template | null>(null);

  const blank = (kind: Template['kind']): Template => ({
    id: newId(),
    kind,
    name: '',
    summary: '',
    title: '',
    description: '',
    priority: kind === 'issue' ? 'media' : 'ninguna',
    labelIds: [],
    activities: [],
    issues: [],
    sections: [],
  });

  const section = (kind: Template['kind'], title: string, icon: ReactNode) => {
    const items = ws.templates.filter((t) => t.kind === kind);
    return (
      <section className="templates-section">
        <header className="templates-head">
          {icon}
          <h3>{title}</h3>
          <span className="count">{items.length}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(blank(kind))}>
            <Plus size={14} /> Nueva
          </button>
        </header>
        <ul className="settings-list">
          {items.map((t) => (
            <li key={t.id} className="settings-row">
              <FileText size={15} className="muted" />
              <div className="template-info">
                <strong>{t.name}</strong>
                <span className="muted">
                  {t.summary ||
                    (kind === 'project'
                      ? `${t.activities.length} actividades · ${t.issues.length} issues · ${t.sections.length} secciones`
                      : t.title || 'Sin título predefinido')}
                </span>
              </div>
              <div className="settings-actions">
                <button type="button" className="icon-btn icon-btn-sm" aria-label={`Editar ${t.name}`} onClick={() => setEditing(t)}>
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm danger"
                  aria-label={`Eliminar ${t.name}`}
                  onClick={() => confirm(`¿Eliminar la plantilla «${t.name}»?`) && dispatch({ type: 'template/delete', templateId: t.id })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="empty">Sin plantillas.</li>}
        </ul>
      </section>
    );
  };

  return (
    <Modal title={`Plantillas · ${group.name}`} onClose={onClose} size="wide">
      <p className="muted">Las plantillas aparecen al crear un issue o un proyecto. También puedes guardar uno existente como plantilla desde su página.</p>
      {section('issue', 'Plantillas de issue', <CircleDot size={16} className="muted" />)}
      {section('project', 'Plantillas de proyecto', <FolderKanban size={16} className="muted" />)}
      {editing && <TemplateEditor template={editing} isNew={!ws.templates.some((t) => t.id === editing.id)} onClose={() => setEditing(null)} />}
    </Modal>
  );
}

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

function TemplateEditor({ template, isNew, onClose }: { template: Template; isNew: boolean; onClose: () => void }) {
  const { group, dispatch } = useGroup();
  const [name, setName] = useState(template.name);
  const [summary, setSummary] = useState(template.summary);
  const [title, setTitle] = useState(template.title);
  const [description, setDescription] = useState(template.description);
  const [priority, setPriority] = useState<Priority>(template.priority);
  const [labelIds, setLabelIds] = useState(template.labelIds);
  const [activities, setActivities] = useState(template.activities.join('\n'));
  const [issues, setIssues] = useState(template.issues.map((i) => i.title).join('\n'));
  const [sections, setSections] = useState(template.sections.map((s) => s.label).join('\n'));
  const isProject = template.kind === 'project';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const keepIssue = (t: string) => template.issues.find((i) => i.title === t) ?? { title: t, description: '', priority: 'media' as Priority };
    const keepSection = (l: string, i: number) =>
      template.sections.find((s) => s.label === l) ?? { label: l, color: PALETTE[(i + 2) % PALETTE.length], content: '' };
    const body = {
      name,
      summary,
      title,
      description,
      priority,
      labelIds,
      activities: isProject ? lines(activities) : [],
      issues: isProject ? lines(issues).map(keepIssue) : [],
      sections: isProject ? lines(sections).map(keepSection) : [],
    };
    if (isNew) dispatch({ type: 'template/add', template: { ...template, ...body } });
    else dispatch({ type: 'template/update', templateId: template.id, patch: body });
    onClose();
  };

  return (
    <Modal title={isNew ? `Nueva plantilla de ${isProject ? 'proyecto' : 'issue'}` : `Editar «${template.name}»`} onClose={onClose} size="wide">
      <form className="form" onSubmit={submit}>
        <div className="field-row">
          <label className="field">
            <span>Nombre</span>
            <input
              data-autofocus
              value={name}
              placeholder={isProject ? 'Ej.: Plan de pruebas' : 'Ej.: Reporte de bug'}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Resumen (opcional)</span>
            <input value={summary} placeholder="Se muestra al elegir la plantilla" onChange={(e) => setSummary(e.target.value)} />
          </label>
        </div>
        {!isProject && (
          <label className="field">
            <span>Título inicial (opcional)</span>
            <input value={title} placeholder="Ej.: Bug: " onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
        <div className="field">
          <span>Descripción</span>
          <MarkdownEditor
            value={description}
            onChange={setDescription}
            groupId={group.id}
            label="Descripción de la plantilla"
            placeholder="Estructura que se copiará en cada nuevo elemento…"
            minRows={6}
          />
        </div>
        <div className="detail-props">
          <span className="chip-trigger-wrap">
            <PriorityPicker value={priority} onChange={setPriority} />
          </span>
          <span className="chip-trigger-wrap">
            <LabelPicker group={group} value={labelIds} onChange={setLabelIds} />
          </span>
        </div>
        {isProject && (
          <div className="field-row field-row-3">
            <label className="field">
              <span>Actividades (una por línea)</span>
              <textarea rows={6} value={activities} onChange={(e) => setActivities(e.target.value)} />
            </label>
            <label className="field">
              <span>Issues iniciales (uno por línea)</span>
              <textarea rows={6} value={issues} onChange={(e) => setIssues(e.target.value)} />
            </label>
            <label className="field">
              <span>Botones personalizados (uno por línea)</span>
              <textarea rows={6} value={sections} onChange={(e) => setSections(e.target.value)} />
            </label>
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            {isNew ? 'Crear plantilla' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
