/**
 * A question that waits for its answer: over the page, which steps back under a veil.
 *
 * The browser's own modal `<dialog>`, so focus stays in it, Escape closes it and the page under it
 * cannot be pressed. It looks as the desk's panels do (`cx-roompop`) and leaves the way they do,
 * with what it said kept for the way out (`useLeaving`).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { SHEET_OUT_MS, useLeaving } from '@/art/movement';

export function Modal({
  open,
  label,
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  /** Escape, or a press beside it. Not called while `open` is false. */
  onClose: () => void;
  children: ReactNode;
}) {
  const { shown, leaving } = useLeaving(open, SHEET_OUT_MS);
  const dialog = useRef<HTMLDialogElement>(null);
  /* What it says while it leaves: the question, not an empty box. */
  const said = useRef(children);
  if (open) said.current = children;

  /*
   * Opened, the focus goes to the dialog itself, or to a field it asks for (`data-autofocus`): not to
   * its first button, which would wear the keyboard's ring for a click and take an Enter as a yes.
   */
  useEffect(() => {
    const element = dialog.current;
    if (!shown || !element || element.open) return;
    element.showModal();
    (element.querySelector<HTMLElement>('[data-autofocus]') ?? element).focus();
  }, [shown]);

  if (!shown) return null;
  return (
    <dialog
      ref={dialog}
      className="cx-modal"
      tabIndex={-1}
      aria-label={label}
      data-leaving={leaving || undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (open) onClose();
      }}
      onClick={(event) => {
        // The dialog itself is only its edge and the veil: what it says is the body inside it.
        if (event.target === event.currentTarget && open) onClose();
      }}
    >
      <div className="cx-modal-body">{said.current}</div>
    </dialog>
  );
}
