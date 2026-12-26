import type { Note, ScheduleTemplate } from '../core/types.ts';
import {
  DAY_NAMES_FULL,
  DAY_NAMES_SHORT,
  formatTimeHHMM,
  formatTimestampShort,
  timeToMinutes,
  WEEKDAY_COLUMNS,
} from '../core/timeUtils.ts';
import {
  createTemplate,
  deleteNote,
  deleteTemplate,
  listNotesByTemplate,
  listTemplates,
  updateTemplate,
} from '../db/repositories.ts';
import { COURSE_COLORS, el } from './dom.ts';
import { openModal } from './modal.ts';

const START_HOUR = 8;
const END_HOUR = 22;
const MINUTES_PER_SLOT = 15;
const TOTAL_SLOTS = ((END_HOUR - START_HOUR) * 60) / MINUTES_PER_SLOT; // 56 rows

export interface TimetableViewController {
  mount: (container: HTMLElement) => Promise<void>;
  destroy: () => void;
}

export function createTimetableView(): TimetableViewController {
  let rootContainer: HTMLElement | null = null;
  let templates: ScheduleTemplate[] = [];

  async function loadAndRender(): Promise<void> {
    templates = await listTemplates();
    render();
  }

  function buildColorPicker(
    initialColor: string,
    onChange: (color: string) => void
  ): HTMLElement {
    let selected = initialColor;
    const container = el('div', { className: 'color-swatches' });

    const renderSwatches = () => {
      container.replaceChildren();
      for (const color of COURSE_COLORS) {
        const btn = el('button', {
          type: 'button',
          className: `color-swatch${selected === color ? ' is-selected' : ''}`,
          'aria-label': `Color ${color}`,
        });
        btn.style.backgroundColor = color;
        btn.addEventListener('click', () => {
          selected = color;
          onChange(color);
          renderSwatches();
        });
        container.append(btn);
      }
    };

    renderSwatches();
    return container;
  }

  function openAddCourseModal(defaultDay: number, defaultStartHour: number): void {
    const modal = openModal('Add Recurring Course');
    let selectedColor: string = COURSE_COLORS[0];

    const titleInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'e.g. Computer Networks',
      required: true,
    });

    const daySelect = el('select', { className: 'select' });
    for (const dayIdx of WEEKDAY_COLUMNS) {
      daySelect.append(el('option', { value: String(dayIdx) }, [DAY_NAMES_FULL[dayIdx]]));
    }
    daySelect.value = String(defaultDay);

    const startInput = el('input', {
      type: 'time',
      className: 'input',
      value: formatTimeHHMM(defaultStartHour, 0),
      required: true,
    });
    const endInput = el('input', {
      type: 'time',
      className: 'input',
      value: formatTimeHHMM(Math.min(22, defaultStartHour + 1), 0),
      required: true,
    });

    const categoryInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'e.g. Lecture, Lab, Study',
    });

    const errorEl = el('div', { className: 'form-error' });

    const cancelBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary' },
      ['Cancel']
    );
    cancelBtn.addEventListener('click', modal.close);

    const form = el('form', { className: 'modal-form' }, [
      el('label', { className: 'field-label' }, ['Course Title', titleInput]),
      el('label', { className: 'field-label' }, ['Day of Week', daySelect]),
      el('div', { className: 'field-row' }, [
        el('label', { className: 'field-label' }, ['Start Time', startInput]),
        el('label', { className: 'field-label' }, ['End Time', endInput]),
      ]),
      el('label', { className: 'field-label' }, ['Category (optional)', categoryInput]),
      el('div', { className: 'field-label' }, [
        'Color',
        buildColorPicker(selectedColor, (c) => {
          selectedColor = c;
        }),
      ]),
      errorEl,
      el('div', { className: 'form-actions' }, [
        cancelBtn,
        el('button', { type: 'submit', className: 'btn btn-primary' }, ['Save Course']),
      ]),
    ]);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        errorEl.textContent = 'Course title is required.';
        return;
      }
      if (timeToMinutes(endInput.value) <= timeToMinutes(startInput.value)) {
        errorEl.textContent = 'End time must be after start time.';
        return;
      }

      await createTemplate({
        title,
        day_of_week: Number(daySelect.value),
        start_time: startInput.value,
        end_time: endInput.value,
        color: selectedColor,
        category: categoryInput.value,
      });
      modal.close();
      await loadAndRender();
    });

    modal.body.append(form);
    queueMicrotask(() => titleInput.focus());
  }

  async function openCourseDetailModal(template: ScheduleTemplate): Promise<void> {
    const modal = openModal(template.title);
    let activeTab: 'edit' | 'notes' = 'edit';
    let linkedNotes: Note[] = await listNotesByTemplate(template.id);
    let selectedColor = template.color;
    let confirmingDelete = false;

    const tabBar = el('div', { className: 'modal-tabs' });
    const tabContent = el('div', { className: 'modal-tab-content' });
    modal.body.append(tabBar, tabContent);

    const renderTabs = () => {
      tabBar.replaceChildren();
      const editTabBtn = el(
        'button',
        {
          type: 'button',
          className: `modal-tab${activeTab === 'edit' ? ' is-active' : ''}`,
        },
        ['Edit Course']
      );
      editTabBtn.addEventListener('click', () => {
        activeTab = 'edit';
        renderTabs();
      });

      const notesTabBtn = el(
        'button',
        {
          type: 'button',
          className: `modal-tab${activeTab === 'notes' ? ' is-active' : ''}`,
        },
        [`Linked Notes (${linkedNotes.length})`]
      );
      notesTabBtn.addEventListener('click', async () => {
        activeTab = 'notes';
        linkedNotes = await listNotesByTemplate(template.id);
        renderTabs();
      });

      tabBar.append(editTabBtn, notesTabBtn);
      tabContent.replaceChildren();

      if (activeTab === 'edit') {
        renderEditTab();
      } else {
        renderNotesTab();
      }
    };

    const renderEditTab = () => {
      const titleInput = el('input', {
        type: 'text',
        className: 'input',
        value: template.title,
        required: true,
      });

      const daySelect = el('select', { className: 'select' });
      for (const dayIdx of WEEKDAY_COLUMNS) {
        daySelect.append(el('option', { value: String(dayIdx) }, [DAY_NAMES_FULL[dayIdx]]));
      }
      daySelect.value = String(template.day_of_week);

      const startInput = el('input', {
        type: 'time',
        className: 'input',
        value: template.start_time,
        required: true,
      });
      const endInput = el('input', {
        type: 'time',
        className: 'input',
        value: template.end_time,
        required: true,
      });
      const categoryInput = el('input', {
        type: 'text',
        className: 'input',
        value: template.category,
        placeholder: 'e.g. Lecture, Lab',
      });
      const errorEl = el('div', { className: 'form-error' });

      const deleteBtn = el(
        'button',
        { type: 'button', className: 'btn btn-danger' },
        [confirmingDelete ? 'Confirm Delete' : 'Delete Course']
      );
      deleteBtn.addEventListener('click', async () => {
        if (!confirmingDelete) {
          confirmingDelete = true;
          deleteBtn.textContent = 'Confirm Delete';
          return;
        }
        await deleteTemplate(template.id);
        modal.close();
        await loadAndRender();
      });

      const form = el('form', { className: 'modal-form' }, [
        el('label', { className: 'field-label' }, ['Course Title', titleInput]),
        el('label', { className: 'field-label' }, ['Day of Week', daySelect]),
        el('div', { className: 'field-row' }, [
          el('label', { className: 'field-label' }, ['Start Time', startInput]),
          el('label', { className: 'field-label' }, ['End Time', endInput]),
        ]),
        el('label', { className: 'field-label' }, ['Category', categoryInput]),
        el('div', { className: 'field-label' }, [
          'Color',
          buildColorPicker(selectedColor, (c) => {
            selectedColor = c;
          }),
        ]),
        errorEl,
        el('div', { className: 'form-actions form-actions-split' }, [
          deleteBtn,
          el('button', { type: 'submit', className: 'btn btn-primary' }, ['Save Changes']),
        ]),
      ]);

      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const title = titleInput.value.trim();
        if (!title) {
          errorEl.textContent = 'Course title is required.';
          return;
        }
        if (timeToMinutes(endInput.value) <= timeToMinutes(startInput.value)) {
          errorEl.textContent = 'End time must be after start time.';
          return;
        }

        await updateTemplate(template.id, {
          title,
          day_of_week: Number(daySelect.value),
          start_time: startInput.value,
          end_time: endInput.value,
          color: selectedColor,
          category: categoryInput.value,
        });
        modal.close();
        await loadAndRender();
      });

      tabContent.append(form);
    };

    const renderNotesTab = () => {
      if (linkedNotes.length === 0) {
        tabContent.append(
          el('div', { className: 'empty-state' }, [
            'No historical notes are linked to this course yet.',
          ])
        );
        return;
      }

      const list = el('div', { className: 'history-notes-list' });
      for (const note of linkedNotes) {
        const delBtn = el(
          'button',
          { type: 'button', className: 'btn-link btn-danger-text' },
          ['Delete']
        );
        delBtn.addEventListener('click', async () => {
          await deleteNote(note.id);
          linkedNotes = await listNotesByTemplate(template.id);
          renderTabs();
        });

        list.append(
          el('article', { className: 'history-note-item' }, [
            el('div', { className: 'history-note-meta' }, [
              el('span', {}, [`Updated ${formatTimestampShort(note.updated_at)}`]),
              delBtn,
            ]),
            el('p', { className: 'history-note-body' }, [
              note.content.trim() || '(Empty note)',
            ]),
          ])
        );
      }
      tabContent.append(list);
    };

    renderTabs();
  }

  function render(): void {
    if (!rootContainer) return;
    rootContainer.replaceChildren();

    const todayDow = new Date().getDay();

    const addCourseBtn = el(
      'button',
      { type: 'button', className: 'btn btn-primary btn-sm' },
      ['+ Add Course']
    );
    addCourseBtn.addEventListener('click', () => {
      openAddCourseModal(todayDow, 9);
    });

    const header = el('div', { className: 'timetable-toolbar' }, [
      el('div', {}, [
        el('h2', { className: 'column-title' }, ['Weekly Timetable (08:00 – 22:00)']),
        el('div', { className: 'column-subtitle' }, [
          'Click any empty cell to add a recurring course, or click a course to edit and inspect its note history.',
        ]),
      ]),
      addCourseBtn,
    ]);

    const dayHeaderRow = el('div', { className: 'timetable-day-headers' }, [
      el('div', { className: 'timetable-corner' }, ['Time']),
      ...WEEKDAY_COLUMNS.map((dayIdx) =>
        el(
          'div',
          { className: `timetable-day-header${dayIdx === todayDow ? ' is-today' : ''}` },
          [DAY_NAMES_SHORT[dayIdx]]
        )
      ),
    ]);

    const grid = el('div', { className: 'timetable-grid' });
    grid.style.gridTemplateRows = `repeat(${TOTAL_SLOTS}, 15px)`;

    // Time labels & empty hourly click targets
    for (let hour = START_HOUR; hour < END_HOUR; hour++) {
      const rowStart = (hour - START_HOUR) * 4 + 1;
      const rowEnd = rowStart + 4;

      const timeLabel = el('div', { className: 'timetable-time-label' }, [
        formatTimeHHMM(hour, 0),
      ]);
      timeLabel.style.gridColumn = '1';
      timeLabel.style.gridRow = `${rowStart} / ${rowEnd}`;
      grid.append(timeLabel);

      WEEKDAY_COLUMNS.forEach((dayIdx, colOffset) => {
        const cell = el('button', {
          type: 'button',
          className: `timetable-slot-cell${dayIdx === todayDow ? ' is-today-col' : ''}`,
          title: `Add course on ${DAY_NAMES_FULL[dayIdx]} at ${formatTimeHHMM(hour, 0)}`,
        });
        cell.style.gridColumn = String(colOffset + 2);
        cell.style.gridRow = `${rowStart} / ${rowEnd}`;
        cell.addEventListener('click', () => {
          openAddCourseModal(dayIdx, hour);
        });
        grid.append(cell);
      });
    }

    // Course blocks positioned on the CSS Grid
    const minMinute = START_HOUR * 60;
    const maxMinute = END_HOUR * 60;

    for (const tpl of templates) {
      const colOffset = WEEKDAY_COLUMNS.indexOf(tpl.day_of_week as (typeof WEEKDAY_COLUMNS)[number]);
      if (colOffset === -1) continue;

      const startMin = Math.max(minMinute, Math.min(maxMinute - MINUTES_PER_SLOT, timeToMinutes(tpl.start_time)));
      const endMin = Math.max(startMin + MINUTES_PER_SLOT, Math.min(maxMinute, timeToMinutes(tpl.end_time)));

      const rowStart = Math.floor((startMin - minMinute) / MINUTES_PER_SLOT) + 1;
      const rowSpan = Math.max(1, Math.ceil((endMin - startMin) / MINUTES_PER_SLOT));

      const block = el('button', {
        type: 'button',
        className: 'course-block',
        title: `${tpl.title} (${tpl.start_time} – ${tpl.end_time})`,
      });
      block.style.gridColumn = String(colOffset + 2);
      block.style.gridRow = `${rowStart} / span ${rowSpan}`;
      block.style.backgroundColor = tpl.color;

      block.append(
        el('span', { className: 'course-block-title' }, [tpl.title]),
        el('span', { className: 'course-block-time' }, [`${tpl.start_time} – ${tpl.end_time}`])
      );
      if (tpl.category) {
        block.append(el('span', { className: 'course-block-cat' }, [tpl.category]));
      }

      block.addEventListener('click', (ev) => {
        ev.stopPropagation();
        void openCourseDetailModal(tpl);
      });

      grid.append(block);
    }

    const scroller = el('div', { className: 'timetable-scroller' }, [dayHeaderRow, grid]);
    const wrapper = el('div', { className: 'timetable-view' }, [header, scroller]);
    rootContainer.append(wrapper);
  }

  return {
    async mount(container: HTMLElement): Promise<void> {
      rootContainer = container;
      await loadAndRender();
    },
    destroy(): void {
      rootContainer = null;
    },
  };
}
