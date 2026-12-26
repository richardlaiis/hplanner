import './styles/main.css';
import { DAY_NAMES_SHORT, formatTimeHHMM, toLocalDateString } from './core/timeUtils.ts';
import { getDb } from './db/client.ts';
import { el } from './ui/dom.ts';
import { createTodayView, type TodayViewController } from './ui/todayView.ts';
import { createTimetableView, type TimetableViewController } from './ui/timetableView.ts';
import { createProjectsView, type ProjectsViewController } from './ui/projectsView.ts';
import { createBrandLogo } from './ui/logo.ts';
import { initTheme, toggleTheme, type ThemeMode } from './ui/theme.ts';
import { openUtilitiesModal } from './ui/utilitiesModal.ts';

type ActiveView = 'today' | 'timetable' | 'projects';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  let currentTheme: ThemeMode = initTheme();

  try {
    await getDb();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appRoot.replaceChildren(
      el('div', { className: 'fatal-error' }, [
        el('h2', {}, ['Failed to initialize SQLite database']),
        el('p', {}, [
          'Make sure you launched the app through Tauri (pnpm tauri dev) rather than a standalone browser tab.',
        ]),
        el('pre', {}, [message]),
      ])
    );
    return;
  }

  let currentView: ActiveView = 'today';
  let todayController: TodayViewController | null = null;
  let timetableController: TimetableViewController | null = null;
  let projectsController: ProjectsViewController | null = null;

  const todayTabBtn = el('button', { type: 'button', className: 'nav-tab is-active' }, ['Today']);
  const timetableTabBtn = el('button', { type: 'button', className: 'nav-tab' }, ['Timetable']);
  const projectsTabBtn = el('button', { type: 'button', className: 'nav-tab' }, ['Projects']);
  const clockEl = el('div', { className: 'topbar-clock' });

  const updateClock = () => {
    const now = new Date();
    clockEl.textContent = `${DAY_NAMES_SHORT[now.getDay()]} ${toLocalDateString(now)} · ${formatTimeHHMM(
      now.getHours(),
      now.getMinutes()
    )}`;
  };
  updateClock();

  const themeBtn = el('button', {
    type: 'button',
    className: 'btn btn-secondary btn-sm theme-toggle-btn',
    title: 'Toggle Dark / Light Mode (Alt+D)',
    'aria-label': 'Toggle Dark or Light Mode',
  });
  const syncThemeBtnLabel = () => {
    themeBtn.textContent = currentTheme === 'dark' ? '☀ Light' : '☾ Dark';
  };
  syncThemeBtnLabel();
  const handleToggleTheme = () => {
    currentTheme = toggleTheme();
    syncThemeBtnLabel();
  };
  themeBtn.addEventListener('click', handleToggleTheme);

  const utilitiesBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      title: 'Keyboard Shortcuts & Data Backup (?)',
      'aria-label': 'Keyboard Shortcuts and Data Backup',
    },
    ['?']
  );
  const openShortcutsAndBackup = () => {
    openUtilitiesModal(async () => {
      await switchView(currentView);
    });
  };
  utilitiesBtn.addEventListener('click', openShortcutsAndBackup);

  const topbar = el('header', { className: 'topbar' }, [
    el('div', { className: 'topbar-brand' }, [
      createBrandLogo(),
      el('span', {}, ['Hate Planner']),
    ]),
    el('nav', { className: 'nav-tabs', 'aria-label': 'Main navigation' }, [
      todayTabBtn,
      timetableTabBtn,
      projectsTabBtn,
    ]),
    el('div', { className: 'topbar-right' }, [clockEl, themeBtn, utilitiesBtn]),
  ]);

  const viewContainer = el('main', { className: 'view-container' });
  appRoot.replaceChildren(topbar, viewContainer);

  const switchView = async (next: ActiveView) => {
    currentView = next;
    todayTabBtn.className = `nav-tab${next === 'today' ? ' is-active' : ''}`;
    timetableTabBtn.className = `nav-tab${next === 'timetable' ? ' is-active' : ''}`;
    projectsTabBtn.className = `nav-tab${next === 'projects' ? ' is-active' : ''}`;

    todayController?.destroy();
    timetableController?.destroy();
    projectsController?.destroy();
    todayController = null;
    timetableController = null;
    projectsController = null;

    if (next === 'today') {
      todayController = createTodayView();
      await todayController.mount(viewContainer);
    } else if (next === 'timetable') {
      timetableController = createTimetableView();
      await timetableController.mount(viewContainer);
    } else {
      projectsController = createProjectsView();
      await projectsController.mount(viewContainer);
    }
  };

  todayTabBtn.addEventListener('click', () => {
    if (currentView !== 'today') void switchView('today');
  });

  timetableTabBtn.addEventListener('click', () => {
    if (currentView !== 'timetable') void switchView('timetable');
  });

  projectsTabBtn.addEventListener('click', () => {
    if (currentView !== 'projects') void switchView('projects');
  });

  await switchView('today');

  // In-app keyboard shortcuts (works identically on Linux Wayland and X11)
  window.addEventListener('keydown', (event) => {
    const hasOpenDialog = document.querySelector('dialog[open]') !== null;
    if (hasOpenDialog) return;

    const key = event.key.toLowerCase();
    const typing = isTypingTarget(event.target);

    // Ctrl+Shift+N or Alt+N: Quick-add context-aware note from any tab
    if (
      ((event.ctrlKey || event.metaKey) && event.shiftKey && key === 'n') ||
      (event.altKey && !event.ctrlKey && !event.metaKey && key === 'n')
    ) {
      event.preventDefault();
      void (async () => {
        if (currentView !== 'today') {
          await switchView('today');
        }
        await todayController?.triggerQuickNote();
      })();
      return;
    }

    // Ctrl+K (anywhere) or '/' (when not typing): focus Notes keyword search
    if (
      ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && key === 'k') ||
      (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === '/')
    ) {
      event.preventDefault();
      void (async () => {
        if (currentView !== 'today') {
          await switchView('today');
        }
        todayController?.focusNoteSearch();
      })();
      return;
    }

    // Alt+1 / Alt+2 / Alt+3: switch main views
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      if (event.key === '1') {
        event.preventDefault();
        if (currentView !== 'today') void switchView('today');
        return;
      }
      if (event.key === '2') {
        event.preventDefault();
        if (currentView !== 'timetable') void switchView('timetable');
        return;
      }
      if (event.key === '3') {
        event.preventDefault();
        if (currentView !== 'projects') void switchView('projects');
        return;
      }
      if (key === 'd') {
        event.preventDefault();
        handleToggleTheme();
        return;
      }
    }

    // '?' (when not typing): open Shortcuts & Backup modal
    if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === '?') {
      event.preventDefault();
      openShortcutsAndBackup();
    }
  });

  // Keep clock and live active-slot highlight in sync without disrupting note editing.
  window.setInterval(() => {
    updateClock();
    if (currentView === 'today') {
      todayController?.refreshLiveIndicators();
    }
  }, 30_000);
}

void bootstrap();
