import { el } from './dom.ts';

export interface ModalHandle {
  dialog: HTMLDialogElement;
  body: HTMLElement;
  close: () => void;
}

export function openModal(title: string, onClose?: () => void): ModalHandle {
  const dialog = el('dialog', { className: 'modal-dialog' });

  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'icon-btn modal-close',
      'aria-label': 'Close modal',
    },
    ['×']
  );

  const header = el('div', { className: 'modal-header' }, [
    el('h2', { className: 'modal-title' }, [title]),
    closeBtn,
  ]);

  const body = el('div', { className: 'modal-body' });
  const surface = el('div', { className: 'modal-surface' }, [header, body]);
  dialog.append(surface);

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    dialog.remove();
    onClose?.();
  };

  const close = () => {
    if (dialog.open) {
      dialog.close();
    } else {
      cleanup();
    }
  };

  closeBtn.addEventListener('click', close);
  dialog.addEventListener('close', cleanup);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      close();
    }
  });

  document.body.append(dialog);
  dialog.showModal();

  return { dialog, body, close };
}
