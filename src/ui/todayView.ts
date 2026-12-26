import type {
  ContextMatch,
  Note,
  ScheduleEvent,
  ScheduleTemplate,
  Task,
} from '../core/types.ts';
import { isSlotActive, resolveCurrentContext } from '../core/contextResolver.ts';
import { renderSafeMarkdown } from '../core/markdown.ts';
import {
  filterNotes,
  isSameLocalDate,
  shiftLocalDate,
  type NoteContextFilter,
} from '../core/noteFilter.ts';
import { parseLocalDateOnly } from '../core/projectAnalytics.ts';
import {
  buildDateWithHHMM,
  DAY_NAMES_FULL,
  formatIsoTime,
  formatTimeHHMM,
  formatTimestampShort,
  toLocalDateString,
  toLocalIsoString,
} from '../core/timeUtils.ts';
import {
  createEvent,
  createNote,
  createStandaloneTask,
  deleteEvent,
  deleteNote,
  deleteTask,
  listAllEvents,
  listEventsForDate,
  listNotes,
  listStandaloneTasks,
  listTemplates,
  toggleTaskDone,
  updateNoteContent,
  updateNoteLink,
} from '../db/repositories.ts';
import { el } from './dom.ts';

interface TimelineEntry {
  kind: 'event' | 'template';
  id: number;
  title: string;
  start: Date;
  end: Date;
  startLabel: string;
  endLabel: string;
  color: string;
  category: string;
}

export interface TodayViewController {
  mount: (container: HTMLElement) => Promise<void>;
  refreshLiveIndicators: () => void;
  triggerQuickNote: () => Promise<void>;
  focusNoteSearch: () => void;
  destroy: () => void;
}

function formatContextBanner(match: ContextMatch): { text: string; isMatched: boolean } {
  if (match.kind === 'inbox' || !match.label) {
    return { text: 'Uncategorized Inbox (no active or nearby schedule)', isMatched: false };
  }

  const phaseText =
    match.phase === 'active'
      ? 'in progress'
      : match.phase === 'before_buffer'
        ? 'starting within 10 min'
        : 'ended within 15 min';

  const kindPrefix = match.kind === 'event' ? 'Event' : 'Course';
  return {
    text: `${kindPrefix}: ${match.label} (${phaseText})`,
    isMatched: true,
  };
}

export function createTodayView(): TodayViewController {
  let rootContainer: HTMLElement | null = null;
  let templates: ScheduleTemplate[] = [];
  let selectedDateEvents: ScheduleEvent[] = [];
  let actualTodayEvents: ScheduleEvent[] = [];
  let allEvents: ScheduleEvent[] = [];
  let notes: Note[] = [];
  let tasks: Task[] = [];

  let selectedDate: Date = new Date();
  let showAddEventForm = false;
  let noteContextFilter: NoteContextFilter = 'all';
  let noteDateFilter: string | null = null;
  let noteSearchQuery = '';
  let pendingFocusNoteId: number | null = null;
  let lastCreatedBanner: string | null = null;

  const previewNoteIds = new Set<number>();
  const saveTimers = new Map<number, number>();

  let timelineListEl: HTMLElement | null = null;
  let contextBannerEl: HTMLElement | null = null;
  let notesListEl: HTMLElement | null = null;
  let notesCountEl: HTMLElement | null = null;
  let searchInputEl: HTMLInputElement | null = null;

  function buildTimelineForDate(targetDate: Date): TimelineEntry[] {
    const targetDow = targetDate.getDay();
    const entries: TimelineEntry[] = [];

    for (const tpl of templates) {
      if (tpl.day_of_week !== targetDow) continue;
      const start = buildDateWithHHMM(targetDate, tpl.start_time);
      const end = buildDateWithHHMM(targetDate, tpl.end_time);
      if (!start || !end) continue;
      entries.push({
        kind: 'template',
        id: tpl.id,
        title: tpl.title,
        start,
        end,
        startLabel: tpl.start_time,
        endLabel: tpl.end_time,
        color: tpl.color,
        category: tpl.category,
      });
    }

    for (const evt of selectedDateEvents) {
      const start = new Date(evt.start_at);
      const end = new Date(evt.end_at);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
      entries.push({
        kind: 'event',
        id: evt.id,
        title: evt.title,
        start,
        end,
        startLabel: formatIsoTime(evt.start_at),
        endLabel: formatIsoTime(evt.end_at),
        color: '#d97706',
        category: 'One-off',
      });
    }

    entries.sort((a, b) => a.start.getTime() - b.start.getTime());
    return entries;
  }

  function resolveNoteLabel(note: Note): { label: string; isInbox: boolean } {
    if (note.linked_event_id !== null) {
      const evt = allEvents.find((e) => e.id === note.linked_event_id);
      if (evt) {
        return { label: `Linked to: ${evt.title}`, isInbox: false };
      }
    }
    if (note.linked_template_id !== null) {
      const tpl = templates.find((t) => t.id === note.linked_template_id);
      if (tpl) {
        return { label: `Linked to: ${tpl.title}`, isInbox: false };
      }
    }
    return { label: 'Uncategorized Inbox', isInbox: true };
  }

  async function loadAllData(): Promise<void> {
    const now = new Date();
    const viewingToday = isSameLocalDate(selectedDate, now);

    const [tplRows, selEventRows, todayEventRows, allEventRows, noteRows, taskRows] =
      await Promise.all([
        listTemplates(),
        listEventsForDate(selectedDate),
        viewingToday ? Promise.resolve(null) : listEventsForDate(now),
        listAllEvents(),
        listNotes(),
        listStandaloneTasks(),
      ]);

    templates = tplRows;
    selectedDateEvents = selEventRows;
    actualTodayEvents = viewingToday ? selEventRows : (todayEventRows ?? []);
    allEvents = allEventRows;
    notes = noteRows;
    tasks = taskRows;
  }

  async function navigateToDate(nextDate: Date): Promise<void> {
    selectedDate = nextDate;
    noteDateFilter = toLocalDateString(nextDate);
    if (noteContextFilter.startsWith('event:')) {
      noteContextFilter = 'all';
    }
    showAddEventForm = false;
    await reloadAndRender();
  }

  function renderDaySwitcherBar(): HTMLElement {
    const now = new Date();
    const viewingToday = isSameLocalDate(selectedDate, now);
    const selectedDateStr = toLocalDateString(selectedDate);

    const prevBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary btn-sm', title: 'Previous day' },
      ['‹ Prev']
    );
    prevBtn.addEventListener('click', () => {
      void navigateToDate(shiftLocalDate(selectedDate, -1));
    });

    const dateInput = el('input', {
      type: 'date',
      className: 'input input-compact day-switcher-input',
      value: selectedDateStr,
      'aria-label': 'Select date for schedule and notes',
    });
    dateInput.addEventListener('change', () => {
      const parsed = parseLocalDateOnly(dateInput.value);
      if (parsed) {
        void navigateToDate(parsed);
      }
    });

    const nextBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary btn-sm', title: 'Next day' },
      ['Next ›']
    );
    nextBtn.addEventListener('click', () => {
      void navigateToDate(shiftLocalDate(selectedDate, 1));
    });

    const todayBtn = el(
      'button',
      {
        type: 'button',
        className: `btn btn-sm ${viewingToday ? 'btn-secondary' : 'btn-primary'}`,
      },
      ['Today']
    );
    todayBtn.addEventListener('click', () => {
      void navigateToDate(new Date());
    });

    const statusBadge = el(
      'span',
      { className: `badge ${viewingToday ? 'badge-linked' : 'badge-soon'}` },
      [
        viewingToday
          ? `Today · ${DAY_NAMES_FULL[selectedDate.getDay()]}, ${selectedDateStr}`
          : `Viewing ${DAY_NAMES_FULL[selectedDate.getDay()]}, ${selectedDateStr}`,
      ]
    );

    return el('div', { className: 'day-switcher-bar' }, [
      el('div', { className: 'day-switcher-controls' }, [
        prevBtn,
        dateInput,
        nextBtn,
        todayBtn,
      ]),
      statusBadge,
    ]);
  }

  function renderTimelineSection(parent: HTMLElement): void {
    const now = new Date();
    const viewingToday = isSameLocalDate(selectedDate, now);
    const dateLabel = `${DAY_NAMES_FULL[selectedDate.getDay()]}, ${toLocalDateString(selectedDate)}`;

    const addToggleBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary btn-sm' },
      [showAddEventForm ? 'Close' : '+ Event']
    );
    addToggleBtn.addEventListener('click', () => {
      showAddEventForm = !showAddEventForm;
      render();
    });

    const header = el('div', { className: 'column-header' }, [
      el('div', {}, [
        el('h2', { className: 'column-title' }, [
          viewingToday ? "Today's Schedule" : 'Day Schedule',
        ]),
        el('div', { className: 'column-subtitle' }, [dateLabel]),
      ]),
      addToggleBtn,
    ]);

    parent.append(header);

    if (showAddEventForm) {
      parent.append(buildAddEventForm(selectedDate, now));
    }

    timelineListEl = el('div', { className: 'timeline-list' });
    populateTimelineList(timelineListEl, now);
    parent.append(timelineListEl);
  }

  function populateTimelineList(listEl: HTMLElement, now: Date): void {
    listEl.replaceChildren();
    const viewingToday = isSameLocalDate(selectedDate, now);
    const entries = buildTimelineForDate(selectedDate);

    if (entries.length === 0) {
      listEl.append(
        el('div', { className: 'empty-state' }, [
          viewingToday
            ? 'No courses or one-off events scheduled for today.'
            : `No courses or one-off events on ${toLocalDateString(selectedDate)}.`,
        ])
      );
      return;
    }

    for (const entry of entries) {
      const active = viewingToday && isSlotActive(entry.start, entry.end, now);
      const filterKey: NoteContextFilter = `${entry.kind}:${entry.id}`;
      const isSelectedFilter = noteContextFilter === filterKey;

      const card = el('div', {
        className: `timeline-card${active ? ' is-active' : ''}${isSelectedFilter ? ' is-filtered' : ''}`,
      });
      card.style.borderLeftColor = entry.color;

      const timeRow = el('div', { className: 'timeline-time-row' }, [
        el('span', { className: 'timeline-time' }, [`${entry.startLabel} – ${entry.endLabel}`]),
        active ? el('span', { className: 'badge badge-live' }, ['NOW']) : null,
      ]);

      const titleRow = el('div', { className: 'timeline-title' }, [entry.title]);

      const metaRow = el('div', { className: 'timeline-meta' }, [
        el('span', { className: 'badge badge-muted' }, [
          entry.kind === 'event' ? 'One-off' : entry.category || 'Recurring',
        ]),
      ]);

      if (entry.kind === 'event') {
        const delBtn = el(
          'button',
          {
            type: 'button',
            className: 'btn-link btn-danger-text',
            title: 'Delete one-off event',
          },
          ['Delete']
        );
        delBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          await deleteEvent(entry.id);
          if (noteContextFilter === filterKey) {
            noteContextFilter = 'all';
          }
          await reloadAndRender();
        });
        metaRow.append(delBtn);
      }

      card.addEventListener('click', () => {
        noteContextFilter = noteContextFilter === filterKey ? 'all' : filterKey;
        render();
      });

      card.append(timeRow, titleRow, metaRow);
      listEl.append(card);
    }
  }

  function buildAddEventForm(targetDate: Date, now: Date): HTMLFormElement {
    const defaultStart = formatTimeHHMM(now.getHours(), Math.floor(now.getMinutes() / 15) * 15);
    const endHour = Math.min(23, now.getHours() + 1);
    const defaultEnd = formatTimeHHMM(endHour, Math.floor(now.getMinutes() / 15) * 15);

    const titleInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'Event title (e.g. Lab meeting)',
      required: true,
    });
    const startInput = el('input', {
      type: 'time',
      className: 'input',
      value: defaultStart,
      required: true,
    });
    const endInput = el('input', {
      type: 'time',
      className: 'input',
      value: defaultEnd,
      required: true,
    });
    const errorEl = el('div', { className: 'form-error' });

    const form = el('form', { className: 'inline-form' }, [
      el('label', { className: 'field-label' }, [
        `Title (${toLocalDateString(targetDate)})`,
        titleInput,
      ]),
      el('div', { className: 'field-row' }, [
        el('label', { className: 'field-label' }, ['Start', startInput]),
        el('label', { className: 'field-label' }, ['End', endInput]),
      ]),
      errorEl,
      el('div', { className: 'form-actions' }, [
        el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, ['Add Event']),
      ]),
    ]);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const title = titleInput.value.trim();
      const startDate = buildDateWithHHMM(targetDate, startInput.value);
      const endDate = buildDateWithHHMM(targetDate, endInput.value);

      if (!title) {
        errorEl.textContent = 'Please enter an event title.';
        return;
      }
      if (!startDate || !endDate || endDate.getTime() <= startDate.getTime()) {
        errorEl.textContent = 'End time must be after start time.';
        return;
      }

      await createEvent({
        title,
        start_at: toLocalIsoString(startDate),
        end_at: toLocalIsoString(endDate),
      });
      showAddEventForm = false;
      await reloadAndRender();
    });

    return form;
  }

  async function createQuickContextNote(): Promise<void> {
    const freshNow = new Date();
    // Refresh today's events before resolving so quick-note always uses up-to-date schedules.
    actualTodayEvents = await listEventsForDate(freshNow);
    const match = resolveCurrentContext(freshNow, actualTodayEvents, templates);
    const newId = await createNote({
      content: '',
      linked_event_id: match.linkedEventId,
      linked_template_id: match.linkedTemplateId,
    });

    noteContextFilter = 'all';
    noteSearchQuery = '';
    const todayStr = toLocalDateString(freshNow);
    if (noteDateFilter !== null && noteDateFilter !== todayStr) {
      noteDateFilter = todayStr;
    }
    previewNoteIds.delete(newId);
    pendingFocusNoteId = newId;
    lastCreatedBanner = match.label
      ? `Auto-linked new note to: ${match.label}`
      : 'No active or nearby schedule found — placed in Uncategorized Inbox.';
    await reloadAndRender();
  }

  function populateNotesList(): void {
    if (!notesListEl) return;
    notesListEl.replaceChildren();

    const visibleNotes = filterNotes(
      notes,
      noteContextFilter,
      noteDateFilter,
      noteSearchQuery,
      (n) => resolveNoteLabel(n).label
    );

    if (notesCountEl) {
      notesCountEl.textContent = `${visibleNotes.length}/${notes.length}`;
    }

    if (visibleNotes.length === 0) {
      let emptyMsg = 'No notes match this filter yet. Click "+ New Note" to capture a thought.';
      if (noteSearchQuery.trim()) {
        emptyMsg = `No notes match "${noteSearchQuery.trim()}".`;
      } else if (noteDateFilter) {
        emptyMsg = `No notes found for ${noteDateFilter} with this filter.`;
      }
      notesListEl.append(el('div', { className: 'empty-state' }, [emptyMsg]));
      return;
    }

    for (const note of visibleNotes) {
      notesListEl.append(buildNoteCard(note));
    }
  }

  function renderNotesSection(parent: HTMLElement): void {
    const now = new Date();
    const currentMatch = resolveCurrentContext(now, actualTodayEvents, templates);

    const newNoteBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-primary btn-sm',
        title: 'Create a new time-aware note (Ctrl+Shift+N / Alt+N)',
      },
      ['+ New Note']
    );
    newNoteBtn.addEventListener('click', () => {
      void createQuickContextNote();
    });

    const header = el('div', { className: 'column-header' }, [
      el('div', {}, [
        el('h2', { className: 'column-title' }, ['Context-Aware Notes']),
        el('div', { className: 'column-subtitle' }, [
          'Auto-matches active schedule (-10m / +15m buffer)',
        ]),
      ]),
      newNoteBtn,
    ]);

    contextBannerEl = el('div', { className: 'context-banner' });
    updateContextBanner(contextBannerEl, currentMatch);

    // Keyword search bar
    const searchInput = el('input', {
      type: 'search',
      className: 'input input-search',
      placeholder: 'Search notes or course... (Ctrl+K)',
      value: noteSearchQuery,
      'aria-label': 'Search notes',
    });
    searchInputEl = searchInput;

    const clearSearchBtn = el(
      'button',
      {
        type: 'button',
        className: `icon-btn search-clear-btn${noteSearchQuery ? '' : ' is-hidden'}`,
        'aria-label': 'Clear search',
        title: 'Clear search',
      },
      ['×']
    );

    searchInput.addEventListener('input', () => {
      noteSearchQuery = searchInput.value;
      clearSearchBtn.classList.toggle('is-hidden', !noteSearchQuery);
      populateNotesList();
    });

    clearSearchBtn.addEventListener('click', () => {
      noteSearchQuery = '';
      searchInput.value = '';
      clearSearchBtn.classList.add('is-hidden');
      populateNotesList();
      searchInput.focus();
    });

    const searchWrap = el('div', { className: 'notes-search-bar' }, [
      searchInput,
      clearSearchBtn,
    ]);

    // Context filter dropdown
    const filterSelect = el('select', {
      className: 'select select-sm',
      'aria-label': 'Filter notes by context',
    });
    filterSelect.append(
      el('option', { value: 'all' }, ['All Contexts']),
      el('option', { value: 'inbox' }, ['Uncategorized Inbox'])
    );

    if (templates.length > 0) {
      const tplGroup = el('optgroup', { label: 'Courses' });
      for (const tpl of templates) {
        tplGroup.append(el('option', { value: `template:${tpl.id}` }, [tpl.title]));
      }
      filterSelect.append(tplGroup);
    }

    if (allEvents.length > 0) {
      const evtGroup = el('optgroup', { label: 'One-off Events' });
      for (const evt of allEvents.slice(0, 30)) {
        evtGroup.append(
          el('option', { value: `event:${evt.id}` }, [
            `${evt.title} (${formatTimestampShort(evt.start_at)})`,
          ])
        );
      }
      filterSelect.append(evtGroup);
    }

    filterSelect.value = noteContextFilter;
    filterSelect.addEventListener('change', () => {
      noteContextFilter = filterSelect.value as NoteContextFilter;
      render();
    });

    // Independent note date filter
    const noteDateInput = el('input', {
      type: 'date',
      className: 'input input-date-sm',
      value: noteDateFilter ?? '',
      'aria-label': 'Filter notes by date',
    });
    noteDateInput.addEventListener('change', () => {
      noteDateFilter = noteDateInput.value ? noteDateInput.value : null;
      render();
    });

    const dateQuickBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary btn-sm' },
      [noteDateFilter ? 'All Dates' : 'This Day']
    );
    dateQuickBtn.addEventListener('click', () => {
      noteDateFilter = noteDateFilter ? null : toLocalDateString(selectedDate);
      render();
    });

    notesCountEl = el('span', { className: 'notes-count-label' });

    const toolbar = el('div', { className: 'notes-toolbar' }, [
      el('div', { className: 'toolbar-group' }, [
        el('span', { className: 'toolbar-label' }, ['Context:']),
        filterSelect,
      ]),
      el('div', { className: 'toolbar-group' }, [
        el('span', { className: 'toolbar-label' }, ['Date:']),
        noteDateInput,
        dateQuickBtn,
      ]),
      notesCountEl,
    ]);

    parent.append(header, contextBannerEl);

    if (lastCreatedBanner) {
      const notice = el('div', { className: 'status-toast' }, [
        el('span', {}, [lastCreatedBanner]),
      ]);
      const dismissBtn = el(
        'button',
        { type: 'button', className: 'icon-btn', 'aria-label': 'Dismiss notice' },
        ['×']
      );
      dismissBtn.addEventListener('click', () => {
        lastCreatedBanner = null;
        notice.remove();
      });
      notice.append(dismissBtn);
      parent.append(notice);
    }

    parent.append(searchWrap, toolbar);

    notesListEl = el('div', { className: 'notes-list' });
    populateNotesList();
    parent.append(notesListEl);
  }

  function updateContextBanner(bannerEl: HTMLElement, match: ContextMatch): void {
    const info = formatContextBanner(match);
    bannerEl.className = `context-banner${info.isMatched ? ' is-matched' : ''}`;
    bannerEl.textContent = `Current context: ${info.text}`;
  }

  function buildNoteCard(note: Note): HTMLElement {
    const { label, isInbox } = resolveNoteLabel(note);
    const badge = el(
      'span',
      { className: `badge ${isInbox ? 'badge-inbox' : 'badge-linked'}` },
      [label]
    );

    const relinkSelect = el('select', {
      className: 'select select-xs',
      'aria-label': 'Reassign note link',
    });
    relinkSelect.append(el('option', { value: 'inbox' }, ['Uncategorized Inbox']));

    if (templates.length > 0) {
      const tplGroup = el('optgroup', { label: 'Courses' });
      for (const tpl of templates) {
        tplGroup.append(
          el('option', { value: `template:${tpl.id}` }, [`${tpl.title} (${tpl.start_time})`])
        );
      }
      relinkSelect.append(tplGroup);
    }

    if (allEvents.length > 0) {
      const evtGroup = el('optgroup', { label: 'One-off Events' });
      for (const evt of allEvents.slice(0, 30)) {
        evtGroup.append(
          el('option', { value: `event:${evt.id}` }, [
            `${evt.title} (${formatTimestampShort(evt.start_at)})`,
          ])
        );
      }
      relinkSelect.append(evtGroup);
    }

    if (note.linked_event_id !== null) {
      relinkSelect.value = `event:${note.linked_event_id}`;
    } else if (note.linked_template_id !== null) {
      relinkSelect.value = `template:${note.linked_template_id}`;
    } else {
      relinkSelect.value = 'inbox';
    }

    relinkSelect.addEventListener('change', async () => {
      const val = relinkSelect.value;
      if (val === 'inbox') {
        await updateNoteLink(note.id, null, null);
      } else if (val.startsWith('template:')) {
        await updateNoteLink(note.id, null, Number(val.slice('template:'.length)));
      } else if (val.startsWith('event:')) {
        const evtId = Number(val.slice('event:'.length));
        const evt = allEvents.find((e) => e.id === evtId);
        await updateNoteLink(note.id, evtId, evt?.template_id ?? null);
      }
      await reloadAndRender();
    });

    const saveStatus = el('span', { className: 'note-save-status' }, [
      `Created ${formatTimestampShort(note.created_at)}`,
    ]);

    const isPreview = previewNoteIds.has(note.id);
    const previewToggleBtn = el(
      'button',
      { type: 'button', className: 'btn-link' },
      [isPreview ? 'Edit' : 'Preview']
    );

    const deleteBtn = el(
      'button',
      { type: 'button', className: 'btn-link btn-danger-text' },
      ['Delete']
    );
    deleteBtn.addEventListener('click', async () => {
      const existingTimer = saveTimers.get(note.id);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        saveTimers.delete(note.id);
      }
      previewNoteIds.delete(note.id);
      await deleteNote(note.id);
      await reloadAndRender();
    });

    let bodyNode: HTMLElement;
    let flushPendingSave: (() => Promise<void>) | null = null;

    if (isPreview) {
      const previewEl = el('div', {
        className: 'note-markdown-preview',
        title: 'Double-click to edit',
      });
      // Safe: renderSafeMarkdown strictly escapes all HTML entities before wrapping markdown tags.
      previewEl.innerHTML = renderSafeMarkdown(note.content);
      previewEl.addEventListener('dblclick', () => {
        previewNoteIds.delete(note.id);
        pendingFocusNoteId = note.id;
        populateNotesList();
      });
      bodyNode = previewEl;
    } else {
      const textarea = el('textarea', {
        className: 'note-textarea',
        placeholder: 'Write your note... (Markdown: # heading, **bold**, - [ ] checklist, `code`)',
        rows: '3',
      });
      textarea.value = note.content;

      const persistContent = async () => {
        const existingTimer = saveTimers.get(note.id);
        if (existingTimer) {
          window.clearTimeout(existingTimer);
          saveTimers.delete(note.id);
        }
        const nextValue = textarea.value;
        if (nextValue === note.content) return;
        note.content = nextValue;
        saveStatus.textContent = 'Saving...';
        await updateNoteContent(note.id, nextValue);
        note.updated_at = toLocalIsoString(new Date());
        saveStatus.textContent = 'Saved';
      };

      flushPendingSave = persistContent;

      textarea.addEventListener('input', () => {
        saveStatus.textContent = 'Unsaved...';
        const prevTimer = saveTimers.get(note.id);
        if (prevTimer) window.clearTimeout(prevTimer);
        const timer = window.setTimeout(() => {
          void persistContent();
        }, 500);
        saveTimers.set(note.id, timer);
      });

      textarea.addEventListener('blur', () => {
        void persistContent();
      });

      if (pendingFocusNoteId === note.id) {
        pendingFocusNoteId = null;
        queueMicrotask(() => {
          textarea.focus();
        });
      }

      bodyNode = textarea;
    }

    previewToggleBtn.addEventListener('click', async () => {
      if (isPreview) {
        previewNoteIds.delete(note.id);
        pendingFocusNoteId = note.id;
      } else {
        if (flushPendingSave) await flushPendingSave();
        previewNoteIds.add(note.id);
      }
      populateNotesList();
    });

    return el('article', { className: 'note-card' }, [
      el('div', { className: 'note-card-header' }, [
        badge,
        el('div', { className: 'note-header-actions' }, [previewToggleBtn, deleteBtn]),
      ]),
      bodyNode,
      el('div', { className: 'note-card-footer' }, [
        el('label', { className: 'relink-control' }, [
          el('span', { className: 'relink-label' }, ['Reassign:']),
          relinkSelect,
        ]),
        saveStatus,
      ]),
    ]);
  }

  function renderTodoSection(parent: HTMLElement): void {
    const remainingCount = tasks.filter((t) => t.is_done === 0).length;

    const header = el('div', { className: 'column-header' }, [
      el('div', {}, [
        el('h2', { className: 'column-title' }, ['Standalone To-Do']),
        el('div', { className: 'column-subtitle' }, [`${remainingCount} remaining`]),
      ]),
    ]);

    const taskInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'Add a quick task...',
    });

    const addForm = el('form', { className: 'todo-add-form' }, [
      taskInput,
      el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, ['Add']),
    ]);

    addForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const title = taskInput.value.trim();
      if (!title) return;
      await createStandaloneTask(title);
      taskInput.value = '';
      await reloadAndRender();
    });

    const listEl = el('ul', { className: 'todo-list' });
    if (tasks.length === 0) {
      listEl.append(
        el('li', { className: 'empty-state' }, ['No standalone tasks yet.'])
      );
    } else {
      for (const task of tasks) {
        const isDone = task.is_done === 1;
        const checkbox = el('input', {
          type: 'checkbox',
          className: 'todo-checkbox',
          checked: isDone,
        });
        checkbox.addEventListener('change', async () => {
          await toggleTaskDone(task.id, checkbox.checked);
          await reloadAndRender();
        });

        const deleteBtn = el(
          'button',
          {
            type: 'button',
            className: 'icon-btn todo-delete',
            'aria-label': `Delete ${task.title}`,
          },
          ['×']
        );
        deleteBtn.addEventListener('click', async () => {
          await deleteTask(task.id);
          await reloadAndRender();
        });

        listEl.append(
          el('li', { className: `todo-item${isDone ? ' is-done' : ''}` }, [
            el('label', { className: 'todo-label' }, [
              checkbox,
              el('span', { className: 'todo-title' }, [task.title]),
            ]),
            deleteBtn,
          ])
        );
      }
    }

    parent.append(header, addForm, listEl);
  }

  function render(): void {
    if (!rootContainer) return;
    rootContainer.replaceChildren();

    const layout = el('div', { className: 'today-layout' });
    const leftCol = el('section', { className: 'panel panel-timeline' });
    const centerCol = el('section', { className: 'panel panel-notes' });
    const rightCol = el('section', { className: 'panel panel-todos' });

    renderTimelineSection(leftCol);
    renderNotesSection(centerCol);
    renderTodoSection(rightCol);

    layout.append(leftCol, centerCol, rightCol);

    const shell = el('div', { className: 'today-shell' }, [
      renderDaySwitcherBar(),
      layout,
    ]);
    rootContainer.append(shell);
  }

  async function reloadAndRender(): Promise<void> {
    await loadAllData();
    render();
  }

  return {
    async mount(container: HTMLElement): Promise<void> {
      rootContainer = container;
      await reloadAndRender();
    },
    refreshLiveIndicators(): void {
      const now = new Date();
      if (timelineListEl) {
        populateTimelineList(timelineListEl, now);
      }
      if (contextBannerEl) {
        const match = resolveCurrentContext(now, actualTodayEvents, templates);
        updateContextBanner(contextBannerEl, match);
      }
    },
    async triggerQuickNote(): Promise<void> {
      await createQuickContextNote();
    },
    focusNoteSearch(): void {
      if (searchInputEl) {
        searchInputEl.focus();
        searchInputEl.select();
      }
    },
    destroy(): void {
      for (const timer of saveTimers.values()) {
        window.clearTimeout(timer);
      }
      saveTimers.clear();
      timelineListEl = null;
      contextBannerEl = null;
      notesListEl = null;
      notesCountEl = null;
      searchInputEl = null;
      rootContainer = null;
    },
  };
}
