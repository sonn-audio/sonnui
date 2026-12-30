/**
 * Settings: a panel at the right of the desk, beside the app and never over it.
 *
 * It is read as the rest of the page is: a list is rows on a hairline, under a part's label; a row
 * is what it is, with a word on it under, and at the right one of three things: how it stands now,
 * with an arrow where the row opens (›, or down where it opens under itself); a switch; or the word
 * that does something, in the label's silver capitals. The one that goes on is the brightest and
 * has the arrow after it. Nothing has a ground or a box of its own. Under the name, where it
 * stands: the one place green may be.
 *
 * The panel takes its own column in the desk's grid (`SideHost`), so the top line and the page give
 * way and the bar under them stays whole: the house can be played while it is set up, and what a
 * change does is seen at once. Without a desk (a phone) it stands over the screen.
 */
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseGlyph } from '@/art/glyphs';
import { SIDE_OUT_MS, useLeaving } from '@/art/movement';
import { useT } from '@/i18n';

/**
 * Where the panel is drawn: the desk's column for it, or on a phone, `alone`, a place in the face over
 * everything. Always inside the face, whose type and controls it wears.
 */
export const SideHost = createContext<{ host: HTMLElement | null; alone: boolean }>({ host: null, alone: true });

export function SettingsPanel({
  open,
  onClose,
  label,
  mark,
  title,
  state,
  sub,
  acts,
  foot,
  asks,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  mark?: ReactNode;
  title: string;
  /** Where it stands, in a few words; `ok` is a verdict, and green. */
  state?: { text: string; ok: boolean } | null;
  /** What it is, in a few words, where a state would stand. */
  sub?: ReactNode;
  /** What the head does besides closing: the room's bell. */
  acts?: ReactNode;
  /** What a page asks at its foot, where it is saved as a whole. Closing is the head's. */
  foot?: ReactNode;
  /** It asks something first, in the place of the panel that waits for it. */
  asks?: boolean;
  children: ReactNode;
}) {
  const { host, alone } = useContext(SideHost);
  const t = useT();
  const { shown, leaving } = useLeaving(open, alone ? 0 : SIDE_OUT_MS);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!shown || !host) return null;
  const panel = (
    <div className="cx-sx" role="dialog" aria-label={label} data-leaving={leaving || undefined} data-alone={alone || undefined} data-asks={asks || undefined}>
      <header className="cx-sx-head">
        {mark && (
          <span className="cx-sx-mark" aria-hidden="true">
            {mark}
          </span>
        )}
        <div className="cx-sx-id">
          <h2 className="cx-sx-name">{title}</h2>
          {state !== undefined && (
            <span className="cx-sx-state" data-ok={state?.ok || undefined}>
              {state?.text ?? '\u00a0'}
            </span>
          )}
          {sub !== undefined && state === undefined && <span className="cx-sx-state">{sub}</span>}
        </div>
        {acts && <span className="cx-sx-head-acts">{acts}</span>}
        <button type="button" className="cx-sx-x" onClick={onClose} aria-label={t('panel.close')}>
          <CloseGlyph size={18} />
        </button>
      </header>
      <div className="cx-sx-body">{children}</div>
      {foot && <footer className="cx-sx-foot">{foot}</footer>}
    </div>
  );
  return createPortal(panel, host);
}

/** A page opened from a row: the way back, its name, and a sentence on it. */
export function SubPage({ back, backTo, title, lead, children }: { back: () => void; backTo: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="cx-sx-page">
      <button type="button" className="cx-sx-back" onClick={back}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {backTo}
      </button>
      <h3 className="cx-sx-title">{title}</h3>
      {lead && <p className="cx-sx-lead">{lead}</p>}
      {children}
    </div>
  );
}

/** A few rows that belong together, under their name. */
export function Group({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section className="cx-sx-sec">
      {label && <span className="cx-sx-lbl">{label}</span>}
      <div className="cx-sx-group">{children}</div>
    </section>
  );
}

/** Before a row's name: a step done (ticked) or still to do (its number). */
export function Lead({ done, n }: { done: boolean; n?: number }) {
  const t = useT();
  return (
    <span className="cx-sx-lead-ic" data-done={done || undefined} aria-label={t(done ? 'panel.stepDone' : 'panel.stepToDo')}>
      {done ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      ) : (
        n
      )}
    </span>
  );
}

/**
 * One row: what it is with a word under it, and at the right a value, a switch or a button. A row
 * with `onOpen` is a button itself, with its value and a › at the right; one that opens under itself
 * says whether it is `expanded`, and its arrow points down.
 */
export function Item({
  lead,
  name,
  desc,
  value,
  control,
  onOpen,
  expanded,
  busy,
  disabled,
  title,
  off,
  big,
  children,
}: {
  lead?: ReactNode;
  name: ReactNode;
  desc?: ReactNode;
  value?: ReactNode;
  control?: ReactNode;
  onOpen?: (() => void) | undefined;
  /** It opens under itself, and whether it is. */
  expanded?: boolean | undefined;
  busy?: boolean | undefined;
  /** It cannot be opened now; `title` says why. */
  disabled?: boolean | undefined;
  title?: string | undefined;
  /** Switched off: its name a shade quieter. */
  off?: boolean | undefined;
  /** The row a page is about, a size larger. */
  big?: boolean | undefined;
  /** What stands under the row, inside the group: a field. */
  children?: ReactNode;
}) {
  const inner = (
    <>
      {lead}
      <span className="cx-sx-what">
        <span className="cx-sx-n">{name}</span>
        {desc !== undefined && desc !== '' && desc !== null && desc !== false && <span className="cx-sx-d">{desc}</span>}
      </span>
      <span className="cx-sx-right">
        {busy && <i className="cx-first-dot" aria-hidden="true" />}
        {value !== undefined && value !== '' && <span className="cx-sx-v">{value}</span>}
        {control}
        {onOpen && (
          <svg className="cx-sx-chev" data-down={expanded === undefined ? undefined : expanded ? 'open' : 'closed'} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        )}
      </span>
    </>
  );
  return (
    <div className="cx-sx-row" data-lead={lead ? true : undefined} data-off={off || undefined} data-big={big || undefined}>
      {onOpen ? (
        <button type="button" className="cx-sx-line" onClick={onOpen} aria-expanded={expanded} aria-busy={busy || undefined} disabled={disabled || busy} title={title}>
          {inner}
        </button>
      ) : (
        <div className="cx-sx-line">{inner}</div>
      )}
      {children !== undefined && children !== null && children !== false && <div className="cx-sx-under">{children}</div>}
    </div>
  );
}

/** A word that does something: silver, lit with an arrow for the one that goes on (`go`), or stepped back (`quiet`). */
export function Btn({
  children,
  onClick,
  go,
  quiet,
  busy,
  disabled,
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  go?: boolean;
  quiet?: boolean;
  busy?: boolean | undefined;
  disabled?: boolean | undefined;
  title?: string | undefined;
}) {
  return (
    <button
      type="button"
      className="cx-sx-btn"
      data-go={go || undefined}
      data-quiet={quiet || undefined}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      title={title}
      onClick={onClick}
    >
      {busy && <i className="cx-first-dot" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** A button that leaves for another site, with the arrow that says so. */
export function OutBtn({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="cx-sx-btn" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 17L17 7M8 7h9v9" />
      </svg>
    </a>
  );
}

/** A value to type or paste, on a line of its own. */
export function Input({
  value,
  onChange,
  placeholder,
  secret,
  onEnter,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  secret?: boolean;
  onEnter?: () => void;
}) {
  return (
    <input
      className="cx-sx-input"
      type={secret ? 'password' : 'text'}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      autoCapitalize="none"
      autoCorrect="off"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onEnter?.();
      }}
    />
  );
}

/** Why something did not go, or what just went, under where it was tried. */
export function Note({ text, alert }: { text: string | null | undefined; alert?: boolean }) {
  return text ? (
    <p className="cx-sx-note" role={alert ? 'alert' : 'status'}>
      {text}
    </p>
  ) : null;
}
