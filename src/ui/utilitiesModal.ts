import { parseAndValidateBackup, type ValidatedBackup } from '../core/backupValidator.ts';
import { buildBackupJson, restoreFromBackup, triggerJsonDownload } from '../db/backup.ts';
import { getResolvedDbPath } from '../db/client.ts';
import { el } from './dom.ts';
import { openModal } from './modal.ts';

const SHORTCUTS: readonly { keys: string; description: string }[] = [
  { keys: 'Ctrl+Shift+N  /  Alt+N', description: 'Quick-add a context-aware note (from any tab)' },
  { keys: 'Ctrl+K  /  /', description: 'Focus the notes keyword search box' },
  { keys: 'Alt+1', description: 'Switch to Today view' },
  { keys: 'Alt+2', description: 'Switch to Timetable view' },
  { keys: 'Alt+3', description: 'Switch to Projects view' },
  { keys: 'Alt+D', description: 'Toggle Dark / Light mode' },
  { keys: '?', description: 'Open this Shortcuts & Backup modal' },
  { keys: 'Esc', description: 'Close any open modal' },
];

export function openUtilitiesModal(onDataRestored?: () => Promise<void>): void {
  const modal = openModal('Shortcuts & Data Backup');

  const tableRows = SHORTCUTS.map((item) =>
    el('div', { className: 'shortcut-row' }, [
      el('kbd', { className: 'kbd' }, [item.keys]),
      el('span', { className: 'shortcut-desc' }, [item.description]),
    ])
  );

  const shortcutsSection = el('section', { className: 'utility-section' }, [
    el('h3', { className: 'utility-heading' }, ['In-App Keyboard Shortcuts']),
    el('div', { className: 'shortcuts-list' }, tableRows),
  ]);

  const dbPath = getResolvedDbPath() ?? '~/.local/share/com.hateplanner.app/hate_planner.db';
  const backupStatus = el('div', { className: 'backup-status' });
  const backupError = el('div', { className: 'form-error' });

  let pendingBackup: ValidatedBackup | null = null;
  let showPasteBox = false;

  const confirmBox = el('div', { className: 'restore-confirm-box is-hidden' });
  const pasteBox = el('div', { className: 'restore-paste-box is-hidden' });

  const setFeedback = (msg: string, isError = false) => {
    backupStatus.textContent = isError ? '' : msg;
    backupError.textContent = isError ? msg : '';
  };

  const renderConfirmBox = () => {
    confirmBox.replaceChildren();
    if (!pendingBackup) {
      confirmBox.classList.add('is-hidden');
      return;
    }

    const d = pendingBackup.data;
    const summaryText = `Ready to restore: ${d.schedule_templates.length} courses, ${d.schedule_events.length} events, ${d.notes.length} notes, ${d.projects.length} projects, ${d.tasks.length} tasks (exported ${pendingBackup.exported_at}).`;

    const cancelRestoreBtn = el(
      'button',
      { type: 'button', className: 'btn btn-secondary btn-sm' },
      ['Cancel']
    );
    cancelRestoreBtn.addEventListener('click', () => {
      pendingBackup = null;
      renderConfirmBox();
    });

    const confirmRestoreBtn = el(
      'button',
      { type: 'button', className: 'btn btn-danger btn-sm' },
      ['Confirm Replace & Restore']
    );
    confirmRestoreBtn.addEventListener('click', async () => {
      if (!pendingBackup) return;
      confirmRestoreBtn.disabled = true;
      try {
        const counts = await restoreFromBackup(pendingBackup);
        pendingBackup = null;
        showPasteBox = false;
        pasteBox.classList.add('is-hidden');
        renderConfirmBox();
        if (onDataRestored) {
          await onDataRestored();
        }
        setFeedback(
          `Restored ${counts.templates} courses, ${counts.events} events, ${counts.notes} notes, ${counts.projects} projects, ${counts.tasks} tasks.`
        );
      } catch (err) {
        setFeedback(`Restore failed: ${err instanceof Error ? err.message : String(err)}`, true);
      } finally {
        confirmRestoreBtn.disabled = false;
      }
    });

    confirmBox.classList.remove('is-hidden');
    confirmBox.append(
      el('div', { className: 'restore-summary' }, [summaryText]),
      el('div', { className: 'restore-warning' }, [
        'Warning: Restoring will replace all current records in your local SQLite database.',
      ]),
      el('div', { className: 'form-actions' }, [cancelRestoreBtn, confirmRestoreBtn])
    );
  };

  const stageJsonForRestore = (rawText: string) => {
    try {
      pendingBackup = parseAndValidateBackup(rawText);
      setFeedback('');
      renderConfirmBox();
    } catch (err) {
      pendingBackup = null;
      renderConfirmBox();
      setFeedback(`Invalid backup file: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  // Export actions
  const downloadBtn = el(
    'button',
    { type: 'button', className: 'btn btn-primary btn-sm' },
    ['Export JSON']
  );
  downloadBtn.addEventListener('click', async () => {
    try {
      const { filename, json, counts } = await buildBackupJson();
      triggerJsonDownload(filename, json);
      setFeedback(
        `Exported ${filename} (${counts.templates} courses, ${counts.events} events, ${counts.notes} notes, ${counts.projects} projects, ${counts.tasks} tasks).`
      );
    } catch (err) {
      setFeedback(`Export failed: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  });

  const copyBtn = el(
    'button',
    { type: 'button', className: 'btn btn-secondary btn-sm' },
    ['Copy JSON']
  );
  copyBtn.addEventListener('click', async () => {
    try {
      const { json, counts } = await buildBackupJson();
      await navigator.clipboard.writeText(json);
      setFeedback(`Copied JSON backup to clipboard (${counts.notes} notes, ${counts.tasks} tasks).`);
    } catch (err) {
      setFeedback(`Clipboard copy failed: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  });

  // Import from file
  const fileInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    className: 'is-hidden',
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    fileInput.value = '';
    stageJsonForRestore(text);
  });

  const importFileBtn = el(
    'button',
    { type: 'button', className: 'btn btn-secondary btn-sm' },
    ['Import JSON File']
  );
  importFileBtn.addEventListener('click', () => fileInput.click());

  // Paste JSON restore toggle
  const pasteToggleBtn = el(
    'button',
    { type: 'button', className: 'btn btn-secondary btn-sm' },
    ['Paste JSON']
  );
  const pasteTextarea = el('textarea', {
    className: 'note-textarea',
    rows: '4',
    placeholder: 'Paste previously exported Hate Planner JSON here...',
  });
  const parsePastedBtn = el(
    'button',
    { type: 'button', className: 'btn btn-primary btn-sm' },
    ['Validate & Preview Restore']
  );
  parsePastedBtn.addEventListener('click', () => {
    stageJsonForRestore(pasteTextarea.value);
  });
  pasteBox.append(pasteTextarea, el('div', { className: 'form-actions' }, [parsePastedBtn]));

  pasteToggleBtn.addEventListener('click', () => {
    showPasteBox = !showPasteBox;
    pasteBox.classList.toggle('is-hidden', !showPasteBox);
    if (showPasteBox) {
      queueMicrotask(() => pasteTextarea.focus());
    }
  });

  const backupSection = el('section', { className: 'utility-section' }, [
    el('h3', { className: 'utility-heading' }, ['Local SQLite Backup & Restore']),
    el('div', { className: 'db-path-box' }, [
      el('span', { className: 'db-path-label' }, ['Database file:']),
      el('code', { className: 'db-path-value' }, [dbPath]),
    ]),
    el('div', { className: 'backup-actions' }, [
      downloadBtn,
      copyBtn,
      importFileBtn,
      pasteToggleBtn,
      fileInput,
    ]),
    pasteBox,
    confirmBox,
    backupStatus,
    backupError,
  ]);

  modal.body.append(shortcutsSection, backupSection);
}
