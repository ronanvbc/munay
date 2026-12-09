import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { User } from '../../shared/types';
import { api, setUnauthorizedHandler } from '../lib/api';
import { ProfileModal, ShortcutsModal } from '../features/auth/AccountModals';
import { LoginScreen, SetupScreen } from '../features/auth/AuthScreens';
import { CommandPalette } from './CommandPalette';
import { IssueComposer } from '../features/issues/IssueComposer';
import { NewProjectModal } from '../features/projects/NewProjectModal';
import { Sidebar } from './Sidebar';
import { switchTheme, type Origin, type Theme } from './theme';
import { AdminPage } from '../features/admin/AdminPage';
import { GroupPage } from '../features/groups/GroupPage';
import { InboxPage } from '../features/inbox/InboxPage';
import { IssuePage } from '../features/issues/IssuePage';
import { MyTasksPage } from '../features/issues/MyTasksPage';
import { ProjectPage } from '../features/projects/ProjectPage';
import { currentLanguage } from '../lib/i18n';
import { adoptAccountLanguage } from '../lib/language';
import { readPref, writePref } from '../lib/prefs';
import { ViewPage } from '../features/views/ViewPage';
import { GroupIssuesPage } from '../features/groups/GroupIssuesPage';
import { MembersPage } from '../features/members/MembersPage';
import { AgentPage } from '../features/agent/AgentPage';
import { QaPage } from '../features/qa/QaPage';
import { QaRepoPage } from '../features/qa/QaRepoPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { ViewsPage } from '../features/views/ViewsPage';
import { NoAccessPage } from '../features/access/NoAccessPage';
import { navigate, useRoute } from '../lib/router';
import { StoreProvider, useStore } from '../lib/store';
import { authTitle, pageTitle, useDocumentTitle } from './title';

type Session = { state: 'loading' } | { state: 'setup' } | { state: 'login' } | { state: 'in'; user: User };

export function AuthGate() {
  // Este componente envuelve toda la web: al cambiar de idioma se vuelve a pintar y con él todo lo de dentro.
  const { t } = useTranslation(['app', 'common']);
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const loggedOut = useCallback(() => setSession({ state: 'login' }), []);
  const loggedIn = useCallback((user: User) => {
    adoptAccountLanguage(user);
    setSession({ state: 'in', user });
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(loggedOut);
    api
      .get<{ user: User | null; needsSetup: boolean }>('/api/session')
      .then((s) => (s.needsSetup ? setSession({ state: 'setup' }) : s.user ? loggedIn(s.user) : setSession({ state: 'login' })))
      .catch(() => setSession({ state: 'login' }));
  }, [loggedOut, loggedIn]);

  // Dentro de la app el título lo pone <App> según la página; aquí solo las pantallas sin sesión.
  useDocumentTitle(session.state === 'in' ? document.title : authTitle(session.state, currentLanguage()));

  switch (session.state) {
    case 'loading':
      return <div className="splash">{t(($) => $.common.loading)}</div>;
    case 'setup':
      return <SetupScreen onDone={loggedIn} />;
    case 'login':
      return <LoginScreen onDone={loggedIn} />;
    case 'in':
      return (
        <StoreProvider key={session.user.id} onLoggedOut={loggedOut}>
          <App />
        </StoreProvider>
      );
  }
}

type Overlay = 'palette' | 'new' | 'issue' | 'shortcuts' | 'profile' | null;

const isTyping = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (readPref('munay-theme', 'dark') === 'light' ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writePref('munay-theme', theme);
  }, [theme]);
  /** Cambia el tema con la ola que nace en `origin` (donde se hizo clic). */
  const toggle = useCallback(
    (origin?: Origin) => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark';
      switchTheme(() => {
        // El atributo se pone aquí (no en el efecto) para que la «foto» nueva ya tenga el tema.
        document.documentElement.dataset.theme = next;
        setTheme(next);
      }, origin);
    },
    [theme],
  );
  return [theme, toggle] as const;
}

function App() {
  const { t } = useTranslation(['app', 'common']);
  const { data, error, setError, saving, offline } = useStore();
  const route = useRoute(data);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [theme, toggleTheme] = useTheme();
  const pendingG = useRef(0);
  const currentGroup = 'groupId' in route ? route.groupId : undefined;
  const currentProject = route.page === 'proyecto' || route.page === 'issue' ? route.projectId : undefined;
  const issueGroup = data.groups.find((g) => g.id === currentGroup) ?? data.groups[0];

  // Pestaña del navegador: dónde estás y cuántas notificaciones sin leer tienes.
  useDocumentTitle(pageTitle(route, data, currentLanguage()));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOverlay((o) => (o === 'palette' ? null : 'palette'));
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(document.activeElement) || document.querySelector('dialog[open]')) return;
      const key = e.key.toLowerCase();
      if (pendingG.current && Date.now() - pendingG.current < 1200) {
        pendingG.current = 0;
        if (key === 'i') navigate({ page: 'inbox' });
        if (key === 'm') navigate({ page: 'mis-tareas' });
        if (key === 'p') navigate({ page: 'proyectos' });
        if (key === 'v') navigate({ page: 'vistas' });
        if (key === 'e') navigate({ page: 'miembros' });
        return;
      }
      if (key === 'g') pendingG.current = Date.now();
      else if (key === 'c') {
        e.preventDefault();
        setOverlay('new');
      } else if (key === 'i') {
        e.preventDefault();
        setOverlay('issue');
      } else if (key === '/') {
        e.preventDefault();
        setOverlay('palette');
      } else if (e.key === '?') setOverlay('shortcuts');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const close = useCallback(() => setOverlay(null), []);
  const openNew = useCallback(() => setOverlay('new'), []);
  const openIssue = useCallback(() => setOverlay('issue'), []);
  const openShortcuts = useCallback(() => setOverlay('shortcuts'), []);

  return (
    <div className="shell">
      <Sidebar
        route={route}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSearch={() => setOverlay('palette')}
        onNewProject={openNew}
        onShortcuts={openShortcuts}
        onProfile={() => setOverlay('profile')}
      />
      <main className="main">
        {route.page === 'inbox' && <InboxPage />}
        {route.page === 'mis-tareas' && <MyTasksPage />}
        {route.page === 'grupo' && <GroupPage groupId={route.groupId} />}
        {route.page === 'proyecto' && <ProjectPage groupId={route.groupId} projectId={route.projectId} tab={route.tab} />}
        {route.page === 'issue' && <IssuePage groupId={route.groupId} projectId={route.projectId} issueId={route.issueId} />}
        {route.page === 'vista' && <ViewPage viewId={route.viewId} />}
        {route.page === 'admin' && <AdminPage />}
        {route.page === 'proyectos' && <ProjectsPage />}
        {route.page === 'agente' && <AgentPage />}
        {route.page === 'automatizacion-qa' && <QaPage />}
        {route.page === 'qa-repo' && <QaRepoPage repoId={route.repoId} />}
        {route.page === 'vistas' && <ViewsPage />}
        {route.page === 'miembros' && <MembersPage />}
        {route.page === 'grupo-tareas' && <GroupIssuesPage groupId={route.groupId} />}
        {route.page === 'sin-acceso' && <NoAccessPage route={route} />}
      </main>

      {overlay === 'palette' && (
        <CommandPalette onClose={close} onNewProject={openNew} onNewIssue={openIssue} onToggleTheme={toggleTheme} onShortcuts={openShortcuts} />
      )}
      {overlay === 'new' && <NewProjectModal groupId={currentGroup} onClose={close} />}
      {overlay === 'issue' && issueGroup && (
        <IssueComposer key={issueGroup.id} group={issueGroup} projectId={issueGroup.id === currentGroup ? currentProject : undefined} onClose={close} />
      )}
      {overlay === 'shortcuts' && <ShortcutsModal onClose={close} />}
      {overlay === 'profile' && <ProfileModal onClose={close} />}

      {saving && (
        <div className="saving" role="status">
          {t(($) => $.status.saving)}
        </div>
      )}
      {offline && (
        <div className="saving saving-offline" role="status">
          {t(($) => $.status.offline)}
        </div>
      )}
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button type="button" className="icon-btn icon-btn-sm" aria-label={t(($) => $.status.closeNotice)} onClick={() => setError(null)}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
