/**
 * The keys of a phone, up before the field they are for.
 *
 * iOS brings them up for a field that is given the focus in the press itself, and for no other. The
 * question is on a page that comes in after the press, so the press puts a field nobody sees in
 * focus, and the real one takes the focus over with the keys already up.
 */
const WAIT_MS = 2000;

export function raiseKeys(): void {
  const stand = document.createElement('input');
  /* Sixteen points, or iOS magnifies the page for it. */
  stand.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;border:0;padding:0;opacity:0;font-size:16px';
  stand.setAttribute('aria-hidden', 'true');
  stand.tabIndex = -1;
  document.body.append(stand);
  stand.addEventListener('blur', () => stand.remove(), { once: true });
  stand.focus({ preventScroll: true });
  setTimeout(() => stand.remove(), WAIT_MS);
}
