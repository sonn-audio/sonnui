/** The small things a finger's pull needs, wherever one is made: see `PlayerSheet` and `MiniBar`. */

/** A tap of the motor, where there is one: iOS has no `vibrate`, and that is fine. */
export function tick(): void {
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(8);
  }
}

/** The click that follows a pull is not a press of what the finger happened to begin on. */
export function swallowClick(): void {
  const stop = (event: MouseEvent): void => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 80);
}

/** Far enough up to be meant. */
const UP_PX = 14;

/** `onPointerDown` for a thing that is pulled up: it answers under way, not once the finger lets go. */
export function pullUp(then: () => void): (event: React.PointerEvent) => void {
  return (event) => {
    const { clientX, clientY, pointerId } = event;
    const move = (moved: PointerEvent): void => {
      const up = clientY - moved.clientY;
      if (moved.pointerId === pointerId && up > UP_PX && up > Math.abs(moved.clientX - clientX)) {
        end();
        document.addEventListener('pointerup', swallowClick, { once: true });
        then();
      }
    };
    const end = (): void => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  };
}
