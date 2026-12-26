import type { Project, Task } from '../core/types.ts';
import {
  buildProjectTaskTree,
  computeCompletionTrend,
  computeDeadlineStatus,
  computeProjectProgress,
  getUpcomingDueTasks,
  type DeadlineStatus,
} from '../core/projectAnalytics.ts';
import {
  createProject,
  createProjectTask,
  deleteProject,
  deleteTask,
  listAllTasks,
  listProjects,
  toggleProjectTaskDone,
  updateProject,
  updateTask,
} from '../db/repositories.ts';
import { createCompletionTrendSvg, createProgressRingSvg } from './charts.ts';
import { COURSE_COLORS, el } from './dom.ts';
import { openModal } from './modal.ts';

export interface ProjectsViewController {
  mount: (container: HTMLElement) => Promise<void>;
  destroy: () => void;
}

function deadlineBadgeClass(status: DeadlineStatus): string {
  switch (status.kind) {
    case 'overdue':
      return 'badge badge-overdue';
    case 'today':
    case 'soon':
      return 'badge badge-soon';
    case 'upcoming':
      return 'badge badge-muted';
    default:
      return 'badge badge-muted';
  }
}

export function createProjectsView(): ProjectsViewController {
  let rootContainer: HTMLElement | null = null;
  let projects: Project[] = [];
  let allTasks: Task[] = [];
  let selectedProjectId: number | null = null;
  let addingSubtaskForTaskId: number | null = null;

  async function loadAllData(): Promise<void> {
    const [projectRows, taskRows] = await Promise.all([listProjects(), listAllTasks()]);
    projects = projectRows;
    allTasks = taskRows;

    if (
      selectedProjectId === null ||
      !projects.some((p) => p.id === selectedProjectId)
    ) {
      selectedProjectId = projects.length > 0 ? projects[0].id : null;
    }
  }

  function tasksForProject(projectId: number): Task[] {
    return allTasks.filter((t) => t.project_id === projectId);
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

  function openProjectModal(existing?: Project): void {
    const modal = openModal(existing ? 'Edit Project' : 'New Project');
    let selectedColor: string = existing?.color ?? COURSE_COLORS[0];
    let confirmingDelete = false;

    const titleInput = el('input', {
      type: 'text',
      className: 'input',
      value: existing?.title ?? '',
      placeholder: 'e.g. Operating Systems Final Project',
      required: true,
    });

    const deadlineInput = el('input', {
      type: 'date',
      className: 'input',
      value: existing?.deadline ?? '',
    });

    const errorEl = el('div', { className: 'form-error' });

    const actionsRow = el('div', {
      className: existing ? 'form-actions form-actions-split' : 'form-actions',
    });

    if (existing) {
      const deleteBtn = el(
        'button',
        { type: 'button', className: 'btn btn-danger' },
        ['Delete Project']
      );
      deleteBtn.addEventListener('click', async () => {
        if (!confirmingDelete) {
          confirmingDelete = true;
          deleteBtn.textContent = 'Confirm Delete';
          return;
        }
        await deleteProject(existing.id);
        modal.close();
        await reloadAndRender();
      });
      actionsRow.append(deleteBtn);
    } else {
      const cancelBtn = el(
        'button',
        { type: 'button', className: 'btn btn-secondary' },
        ['Cancel']
      );
      cancelBtn.addEventListener('click', modal.close);
      actionsRow.append(cancelBtn);
    }

    actionsRow.append(
      el('button', { type: 'submit', className: 'btn btn-primary' }, [
        existing ? 'Save Changes' : 'Create Project',
      ])
    );

    const form = el('form', { className: 'modal-form' }, [
      el('label', { className: 'field-label' }, ['Project Title', titleInput]),
      el('label', { className: 'field-label' }, ['Deadline (optional)', deadlineInput]),
      el('div', { className: 'field-label' }, [
        'Color',
        buildColorPicker(selectedColor, (c) => {
          selectedColor = c;
        }),
      ]),
      errorEl,
      actionsRow,
    ]);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        errorEl.textContent = 'Project title is required.';
        return;
      }

      if (existing) {
        await updateProject(existing.id, {
          title,
          deadline: deadlineInput.value || null,
          color: selectedColor,
        });
      } else {
        const newId = await createProject({
          title,
          deadline: deadlineInput.value || null,
          color: selectedColor,
        });
        selectedProjectId = newId;
      }

      modal.close();
      await reloadAndRender();
    });

    modal.body.append(form);
    queueMicrotask(() => titleInput.focus());
  }

  function openEditTaskModal(task: Task): void {
    const modal = openModal(task.parent_task_id === null ? 'Edit Task' : 'Edit Subtask');

    const titleInput = el('input', {
      type: 'text',
      className: 'input',
      value: task.title,
      required: true,
    });

    const dueInput = el('input', {
      type: 'date',
      className: 'input',
      value: task.due_date ?? '',
    });

    const weightInput = el('input', {
      type: 'number',
      className: 'input',
      min: '1',
      max: '100',
      value: String(task.weight),
      required: true,
    });

    const errorEl = el('div', { className: 'form-error' });

    const cancelBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary' },
      ['Cancel']
    );
    cancelBtn.addEventListener('click', modal.close);

    const form = el('form', { className: 'modal-form' }, [
      el('label', { className: 'field-label' }, ['Title', titleInput]),
      el('div', { className: 'field-row' }, [
        el('label', { className: 'field-label' }, ['Due Date (optional)', dueInput]),
        el('label', { className: 'field-label' }, ['Weight', weightInput]),
      ]),
      errorEl,
      el('div', { className: 'form-actions' }, [
        cancelBtn,
        el('button', { type: 'submit', className: 'btn btn-primary' }, ['Save']),
      ]),
    ]);

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const title = titleInput.value.trim();
      const weight = Number(weightInput.value);
      if (!title) {
        errorEl.textContent = 'Task title is required.';
        return;
      }
      if (!Number.isFinite(weight) || weight < 1) {
        errorEl.textContent = 'Weight must be at least 1.';
        return;
      }

      await updateTask(task.id, {
        title,
        due_date: dueInput.value || null,
        weight,
      });
      modal.close();
      await reloadAndRender();
    });

    modal.body.append(form);
    queueMicrotask(() => titleInput.focus());
  }

  function renderAnalyticsStrip(now: Date): HTMLElement {
    const projectTasksOnly = allTasks.filter((t) => t.project_id !== null);
    const overallProgress = computeProjectProgress(projectTasksOnly);
    const trendPoints = computeCompletionTrend(allTasks, now, 14);
    const total14d = trendPoints.reduce((sum, pt) => sum + pt.count, 0);
    const upcomingDue = getUpcomingDueTasks(allTasks, projects, now, 5);

    // Card 1: Overall Weighted Progress + Per-Project Mini Bars
    const miniBars = el('div', { className: 'mini-progress-list' });
    for (const proj of projects.slice(0, 3)) {
      const prog = computeProjectProgress(tasksForProject(proj.id));
      const fill = el('div', { className: 'progress-bar-fill' });
      fill.style.width = `${prog.percent}%`;
      fill.style.backgroundColor = proj.color;

      miniBars.append(
        el('div', { className: 'mini-progress-row' }, [
          el('div', { className: 'mini-progress-meta' }, [
            el('span', { className: 'mini-progress-name' }, [proj.title]),
            el('span', { className: 'mini-progress-pct' }, [`${prog.percent}%`]),
          ]),
          el('div', { className: 'progress-bar-track progress-bar-thin' }, [fill]),
        ])
      );
    }

    const overallCard = el('div', { className: 'analytics-card' }, [
      el('div', { className: 'analytics-card-header' }, [
        el('h3', { className: 'analytics-title' }, ['Overall Project Progress']),
        el('span', { className: 'badge badge-muted' }, [
          `${overallProgress.completedItems}/${overallProgress.totalItems} items`,
        ]),
      ]),
      el('div', { className: 'overall-progress-body' }, [
        createProgressRingSvg(overallProgress.percent, 'var(--accent)', 72, 7),
        projects.length > 0
          ? miniBars
          : el('div', { className: 'analytics-empty' }, [
              'Create a project to track weighted progress.',
            ]),
      ]),
    ]);

    // Card 2: 14-Day Completion Trend
    const trendCard = el('div', { className: 'analytics-card' }, [
      el('div', { className: 'analytics-card-header' }, [
        el('h3', { className: 'analytics-title' }, ['14-Day Completion Trend']),
        el('span', { className: 'badge badge-linked' }, [`${total14d} done`]),
      ]),
      el('div', { className: 'trend-chart-wrap' }, [
        createCompletionTrendSvg(trendPoints),
      ]),
    ]);

    // Card 3: Upcoming Deadlines & Due Tasks
    const upcomingList = el('div', { className: 'upcoming-list' });
    if (upcomingDue.length === 0) {
      upcomingList.append(
        el('div', { className: 'analytics-empty' }, ['No upcoming due tasks.'])
      );
    } else {
      for (const item of upcomingDue) {
        const dot = el('span', { className: 'project-dot' });
        dot.style.backgroundColor = item.projectColor;

        const row = el('button', { type: 'button', className: 'upcoming-row' }, [
          dot,
          el('div', { className: 'upcoming-info' }, [
            el('div', { className: 'upcoming-task-title' }, [item.task.title]),
            el('div', { className: 'upcoming-project-name' }, [
              item.projectTitle ?? 'Standalone To-Do',
            ]),
          ]),
          el('span', { className: deadlineBadgeClass(item.deadline) }, [
            item.deadline.label,
          ]),
        ]);

        row.addEventListener('click', () => {
          if (item.task.project_id !== null) {
            selectedProjectId = item.task.project_id;
            addingSubtaskForTaskId = null;
            render();
          }
        });

        upcomingList.append(row);
      }
    }

    const upcomingCard = el('div', { className: 'analytics-card' }, [
      el('div', { className: 'analytics-card-header' }, [
        el('h3', { className: 'analytics-title' }, ['Upcoming Due Tasks']),
        el('span', { className: 'badge badge-muted' }, [`${upcomingDue.length}`]),
      ]),
      upcomingList,
    ]);

    return el('div', { className: 'analytics-strip' }, [
      overallCard,
      trendCard,
      upcomingCard,
    ]);
  }

  function renderProjectsSidebar(now: Date): HTMLElement {
    const newBtn = el(
      'button',
      { type: 'button', className: 'btn btn-primary btn-sm' },
      ['+ New Project']
    );
    newBtn.addEventListener('click', () => openProjectModal());

    const header = el('div', { className: 'column-header' }, [
      el('div', {}, [
        el('h2', { className: 'column-title' }, ['Projects']),
        el('div', { className: 'column-subtitle' }, [`${projects.length} total`]),
      ]),
      newBtn,
    ]);

    const list = el('div', { className: 'projects-list' });
    if (projects.length === 0) {
      list.append(
        el('div', { className: 'empty-state' }, [
          'No projects yet. Click "+ New Project" to get started.',
        ])
      );
    } else {
      for (const proj of projects) {
        const prog = computeProjectProgress(tasksForProject(proj.id));
        const deadline = computeDeadlineStatus(proj.deadline, now);
        const isSelected = proj.id === selectedProjectId;

        const barFill = el('div', { className: 'progress-bar-fill' });
        barFill.style.width = `${prog.percent}%`;
        barFill.style.backgroundColor = proj.color;

        const card = el('button', {
          type: 'button',
          className: `project-card${isSelected ? ' is-selected' : ''}`,
        });
        card.style.borderLeftColor = proj.color;

        card.append(
          el('div', { className: 'project-card-top' }, [
            el('span', { className: 'project-card-title' }, [proj.title]),
            el('span', { className: deadlineBadgeClass(deadline) }, [deadline.label]),
          ]),
          el('div', { className: 'progress-bar-track' }, [barFill]),
          el('div', { className: 'project-card-stats' }, [
            el('span', {}, [`${prog.completedItems}/${prog.totalItems} done`]),
            el('span', { className: 'project-card-pct' }, [`${prog.percent}%`]),
          ])
        );

        card.addEventListener('click', () => {
          selectedProjectId = proj.id;
          addingSubtaskForTaskId = null;
          render();
        });

        list.append(card);
      }
    }

    return el('aside', { className: 'panel projects-sidebar' }, [header, list]);
  }

  function renderProjectDetailPanel(now: Date): HTMLElement {
    const selected = projects.find((p) => p.id === selectedProjectId) ?? null;

    if (!selected) {
      return el('section', { className: 'panel project-detail-panel' }, [
        el('div', { className: 'empty-state' }, [
          'Select a project from the left, or create a new project to manage its checklist.',
        ]),
      ]);
    }

    const projTasks = tasksForProject(selected.id);
    const progress = computeProjectProgress(projTasks);
    const deadline = computeDeadlineStatus(selected.deadline, now);
    const tree = buildProjectTaskTree(projTasks);

    const colorDot = el('span', { className: 'project-dot project-dot-lg' });
    colorDot.style.backgroundColor = selected.color;

    const editProjectBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary btn-sm' },
      ['Edit Project']
    );
    editProjectBtn.addEventListener('click', () => openProjectModal(selected));

    const header = el('div', { className: 'project-detail-header' }, [
      el('div', { className: 'project-detail-heading' }, [
        el('div', { className: 'project-detail-title-row' }, [
          colorDot,
          el('h2', { className: 'project-detail-title' }, [selected.title]),
        ]),
        el('div', { className: 'project-detail-meta' }, [
          el('span', { className: deadlineBadgeClass(deadline) }, [
            selected.deadline ? `${selected.deadline} · ${deadline.label}` : 'No deadline',
          ]),
          el('span', { className: 'column-subtitle' }, [
            `${progress.completedItems}/${progress.totalItems} checklist items · weight ${progress.completedWeight}/${progress.totalWeight}`,
          ]),
        ]),
      ]),
      el('div', { className: 'project-detail-actions' }, [
        createProgressRingSvg(progress.percent, selected.color, 56, 6),
        editProjectBtn,
      ]),
    ]);

    // Quick-add top-level task form
    const taskTitleInput = el('input', {
      type: 'text',
      className: 'input',
      placeholder: 'Add a top-level task...',
      required: true,
    });
    const taskDueInput = el('input', {
      type: 'date',
      className: 'input input-compact',
      'aria-label': 'Task due date',
      title: 'Due date (optional)',
    });
    const taskWeightInput = el('input', {
      type: 'number',
      className: 'input input-weight',
      min: '1',
      max: '100',
      value: '1',
      'aria-label': 'Task weight',
      title: 'Weight (default 1)',
    });

    const addTaskForm = el('form', { className: 'project-task-add-form' }, [
      taskTitleInput,
      taskDueInput,
      el('label', { className: 'weight-inline-label', title: 'Task weight (default 1)' }, [
        'W:',
        taskWeightInput,
      ]),
      el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, ['Add Task']),
    ]);

    addTaskForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const title = taskTitleInput.value.trim();
      if (!title) return;
      await createProjectTask({
        project_id: selected.id,
        parent_task_id: null,
        title,
        due_date: taskDueInput.value || null,
        weight: Number(taskWeightInput.value) || 1,
      });
      await reloadAndRender();
    });

    // 2-level Checklist
    const checklist = el('div', { className: 'checklist-tree' });
    if (tree.length === 0) {
      checklist.append(
        el('div', { className: 'empty-state' }, [
          'No tasks in this project yet. Add a top-level task above, then break it down into subtasks.',
        ])
      );
    } else {
      for (const node of tree) {
        checklist.append(buildParentTaskNode(selected.id, node.task, node.subtasks, now));
      }
    }

    return el('section', { className: 'panel project-detail-panel' }, [
      header,
      addTaskForm,
      checklist,
    ]);
  }

  function buildParentTaskNode(
    projectId: number,
    task: Task,
    subtasks: Task[],
    now: Date
  ): HTMLElement {
    const isDone = task.is_done === 1;
    const doneSubCount = subtasks.filter((s) => s.is_done === 1).length;

    const checkbox = el('input', {
      type: 'checkbox',
      className: 'todo-checkbox',
      checked: isDone,
    });
    checkbox.addEventListener('change', async () => {
      await toggleProjectTaskDone(task.id, checkbox.checked);
      await reloadAndRender();
    });

    const badges = el('div', { className: 'task-badges' });
    if (subtasks.length > 0) {
      badges.append(
        el('span', { className: 'badge badge-muted' }, [
          `${doneSubCount}/${subtasks.length} subtasks`,
        ])
      );
    }
    if (task.due_date) {
      const due = computeDeadlineStatus(task.due_date, now);
      badges.append(
        el('span', { className: deadlineBadgeClass(due) }, [`${task.due_date} (${due.label})`])
      );
    }
    if (task.weight !== 1 && subtasks.length === 0) {
      badges.append(el('span', { className: 'badge badge-linked' }, [`w:${task.weight}`]));
    }

    const addSubBtn = el(
      'button',
      { type: 'button', className: 'btn-link' },
      [addingSubtaskForTaskId === task.id ? 'Cancel' : '+ Subtask']
    );
    addSubBtn.addEventListener('click', () => {
      addingSubtaskForTaskId = addingSubtaskForTaskId === task.id ? null : task.id;
      render();
    });

    const editBtn = el('button', { type: 'button', className: 'btn-link' }, ['Edit']);
    editBtn.addEventListener('click', () => openEditTaskModal(task));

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

    const parentRow = el('div', { className: `checklist-row${isDone ? ' is-done' : ''}` }, [
      el('label', { className: 'checklist-label' }, [
        checkbox,
        el('span', { className: 'checklist-title' }, [task.title]),
      ]),
      badges,
      el('div', { className: 'checklist-actions' }, [addSubBtn, editBtn, deleteBtn]),
    ]);

    const wrapper = el('div', { className: 'checklist-node' }, [parentRow]);

    if (addingSubtaskForTaskId === task.id) {
      const subTitleInput = el('input', {
        type: 'text',
        className: 'input',
        placeholder: 'Add a subtask...',
        required: true,
      });
      const subDueInput = el('input', {
        type: 'date',
        className: 'input input-compact',
        'aria-label': 'Subtask due date',
      });
      const subWeightInput = el('input', {
        type: 'number',
        className: 'input input-weight',
        min: '1',
        max: '100',
        value: '1',
        'aria-label': 'Subtask weight',
      });

      const subForm = el('form', { className: 'subtask-add-form' }, [
        subTitleInput,
        subDueInput,
        el('label', { className: 'weight-inline-label' }, ['W:', subWeightInput]),
        el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, ['Add']),
      ]);

      subForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const title = subTitleInput.value.trim();
        if (!title) return;
        await createProjectTask({
          project_id: projectId,
          parent_task_id: task.id,
          title,
          due_date: subDueInput.value || null,
          weight: Number(subWeightInput.value) || 1,
        });
        addingSubtaskForTaskId = null;
        await reloadAndRender();
      });

      wrapper.append(subForm);
      queueMicrotask(() => subTitleInput.focus());
    }

    if (subtasks.length > 0) {
      const subList = el('div', { className: 'subtask-list' });
      for (const sub of subtasks) {
        subList.append(buildSubtaskRow(sub, now));
      }
      wrapper.append(subList);
    }

    return wrapper;
  }

  function buildSubtaskRow(sub: Task, now: Date): HTMLElement {
    const isDone = sub.is_done === 1;
    const checkbox = el('input', {
      type: 'checkbox',
      className: 'todo-checkbox',
      checked: isDone,
    });
    checkbox.addEventListener('change', async () => {
      await toggleProjectTaskDone(sub.id, checkbox.checked);
      await reloadAndRender();
    });

    const badges = el('div', { className: 'task-badges' });
    if (sub.due_date) {
      const due = computeDeadlineStatus(sub.due_date, now);
      badges.append(
        el('span', { className: deadlineBadgeClass(due) }, [`${sub.due_date} (${due.label})`])
      );
    }
    if (sub.weight !== 1) {
      badges.append(el('span', { className: 'badge badge-linked' }, [`w:${sub.weight}`]));
    }

    const editBtn = el('button', { type: 'button', className: 'btn-link' }, ['Edit']);
    editBtn.addEventListener('click', () => openEditTaskModal(sub));

    const deleteBtn = el(
      'button',
      {
        type: 'button',
        className: 'icon-btn todo-delete',
        'aria-label': `Delete ${sub.title}`,
      },
      ['×']
    );
    deleteBtn.addEventListener('click', async () => {
      await deleteTask(sub.id);
      await reloadAndRender();
    });

    return el('div', { className: `checklist-row subtask-row${isDone ? ' is-done' : ''}` }, [
      el('label', { className: 'checklist-label' }, [
        checkbox,
        el('span', { className: 'checklist-title' }, [sub.title]),
      ]),
      badges,
      el('div', { className: 'checklist-actions' }, [editBtn, deleteBtn]),
    ]);
  }

  function render(): void {
    if (!rootContainer) return;
    rootContainer.replaceChildren();
    const now = new Date();

    const workspace = el('div', { className: 'projects-workspace' }, [
      renderProjectsSidebar(now),
      renderProjectDetailPanel(now),
    ]);

    const layout = el('div', { className: 'projects-layout' }, [
      renderAnalyticsStrip(now),
      workspace,
    ]);

    rootContainer.append(layout);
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
    destroy(): void {
      rootContainer = null;
    },
  };
}
