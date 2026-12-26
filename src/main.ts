import './styles/main.css';
import { DAY_NAMES_SHORT, formatTimeHHMM, toLocalDateString } from './core/timeUtils.ts';
import { getDb } from './db/client.ts';
import { el } from './ui/dom.ts';
import { createTodayView, type TodayViewController } from './ui/todayView.ts';
import { createTimetableView, type TimetableViewController } from './ui/timetableView.ts';
import { createProjectsView, type ProjectsViewController } from './ui/projectsView.ts';

type ActiveView = 'today' | 'timetable' | 'projects';

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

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

  const topbar = el('header', { className: 'topbar' }, [
    el('div', { className: 'topbar-brand' }, [
      el('span', { className: 'brand-dot' }),
      el('span', {}, ['Hate Planner']),
    ]),
    el('nav', { className: 'nav-tabs', 'aria-label': 'Main navigation' }, [
      todayTabBtn,
      timetableTabBtn,
      projectsTabBtn,
    ]),
    clockEl,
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

  // Keep clock and live active-slot highlight in sync without disrupting note editing.
  window.setInterval(() => {
    updateClock();
    if (currentView === 'today') {
      todayController?.refreshLiveIndicators();
    }
  }, 30_000);
}

void bootstrap();
