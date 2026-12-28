/**
 * The pieces every setting is made of, in the settings' own language (`art/settings/Panel.tsx`):
 * a row of two lines, what it is and a word on it, with at its right a switch, a value or a
 * button; a choice that opens under its row; a field; the name over a few rows; and the head of a
 * page opened from a row, with the way back.
 *
 * Rows that stand together make one group on a lifted ground: see `.cx-sx-row`. Nothing is
 * coloured for a state; the words say it, and green is kept for a verdict.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { refused } from '@/art/FirstMusic';
import { Item } from '@/art/settings/Panel';
import { useT } from '@/i18n';

export { refused };

/** A row: its name with a word under it, what it does at the right, and what opens under it. */
export function Row({
  name,
  note,
  on,
  big,
  act,
  children,
}: {
  name: ReactNode;
  note?: ReactNode;
  /** Switched off: its name a shade quieter. Left out, the row only says what there is. */
  on?: boolean;
  /** The row a page is about: the speaker itself. */
  big?: boolean;
  act?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Item name={name} desc={note} control={act} off={on === false} big={big}>
      {children}
    </Item>
  );
}

/** The word that does it, as a button. Busy, a breathing dot stands before it. */
export function Act({
  children,
  onClick,
  busy,
  disabled,
  title,
  expanded,
}: {
  children: ReactNode;
  onClick: () => void;
  busy?: boolean | undefined;
  disabled?: boolean | undefined;
  title?: string | undefined;
  expanded?: boolean | undefined;
}) {
  return (
    <button type="button" className="cx-sx-btn" onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined} title={title} aria-expanded={expanded}>
      {busy ? <i className="cx-first-dot" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/** More than one button at the right of a row. */
export function Acts({ children }: { children: ReactNode }) {
  return <span className="cx-sx-acts">{children}</span>;
}

/**
 * A switch, drawn as one: on, it is lit and its knob is at the right; off, a hairline with the knob
 * at the left. While its change is on its way the knob breathes; one that cannot be changed now is
 * dimmed, standing as it is.
 */
export function Toggle({ on, onChange, busy, disabled, title }: { on: boolean; onChange: (next: boolean) => void; busy?: boolean; disabled?: boolean; title?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      className="cx-first-act cx-switch"
      role="switch"
      aria-checked={on}
      aria-busy={busy || undefined}
      onClick={() => onChange(!on)}
      disabled={disabled || busy}
      title={title ?? t(on ? 'setupParts.turnOff' : 'setupParts.turnOn')}
    >
      <i className="cx-switch-knob" aria-hidden="true" />
    </button>
  );
}

export type Option<T extends string> = { value: T; label: string; disabled?: string | undefined };

/**
 * The ways a setting can be, side by side: the one it is lit, one that cannot be now dimmed with why
 * on it. A press takes it.
 */
export function Choose<T extends string>({ options, value, onPick }: { options: Option<T>[]; value: T | undefined; onPick: (value: T) => void }) {
  return (
    <div className="cx-sx-choose" role="radiogroup">
      {options.map((option) => (
        <button
          type="button"
          role="radio"
          key={option.value}
          className="cx-sx-opt"
          aria-checked={option.value === value}
          data-on={option.value === value || undefined}
          disabled={Boolean(option.disabled)}
          title={option.disabled}
          onClick={() => onPick(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A row whose value is one of a few: its name, what it is now, and `Change`, which opens the ways
 * under it. Saved as soon as one is pressed.
 */
export function ChoiceRow<T extends string>({
  name,
  options,
  value,
  onPick,
  busy,
  disabled,
  lead,
}: {
  name: string;
  options: Option<T>[];
  value: T | undefined;
  onPick: (value: T) => void | Promise<void>;
  busy?: boolean | undefined;
  disabled?: string | undefined;
  /** A line on what the ways mean, shown with them. */
  lead?: string | undefined;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const now = options.find((option) => option.value === value)?.label ?? value ?? '';
  return (
    <Row
      name={name}
      note={now}
      act={
        <Act onClick={() => setOpen((was) => !was)} busy={busy} disabled={Boolean(disabled)} title={disabled} expanded={open}>
          {t(open ? 'setupParts.close' : 'setupParts.change')}
        </Act>
      }
    >
      {open && (
        <div className="cx-set-under">
          {lead && <p className="cx-set-say">{lead}</p>}
          <Choose
            options={options}
            value={value}
            onPick={(next) => {
              setOpen(false);
              if (next !== value) void onPick(next);
            }}
          />
        </div>
      )}
    </Row>
  );
}

/**
 * A value typed in: saved when it is left or Enter is pressed, and only when it changed. Empty
 * means the default, which the placeholder shows. A short one stands at the row's right; a `wide`
 * one under it.
 */
export function Field({
  name,
  value,
  onSave,
  placeholder,
  note,
  type = 'text',
  wide,
  prose,
}: {
  name: string;
  value: string;
  onSave: (value: string) => void | Promise<void>;
  placeholder?: string;
  note?: string;
  type?: 'text' | 'number' | 'password';
  wide?: boolean;
  /** Words rather than an address: a wide field in the page's own letter, not mono. */
  prose?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const leave = (): void => {
    if (text.trim() !== value.trim()) void onSave(text.trim());
  };
  const input = (
    <input
      className="cx-sx-input"
      data-short={wide ? undefined : true}
      data-prose={prose || undefined}
      type={type}
      inputMode={type === 'number' ? 'numeric' : undefined}
      value={text}
      placeholder={placeholder}
      aria-label={name}
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      autoComplete="off"
      onChange={(event) => setText(event.target.value)}
      onBlur={leave}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
    />
  );
  return wide ? (
    <Row name={name} note={note}>
      {input}
    </Row>
  ) : (
    <Row name={name} note={note} act={input} />
  );
}

/** The name over a few rows. */
export function Lbl({ children }: { children: ReactNode }) {
  return <span className="cx-sx-lbl">{children}</span>;
}

/** Why something did not go, under where it was tried. */
export function Said({ text }: { text: string | null | undefined }) {
  return text ? (
    <p className="cx-sx-note" role="alert">
      {text}
    </p>
  ) : null;
}

/** The head of a page opened from a row: the way back, its name, and a sentence on it. */
export function PageHead({ title, lead, back, backTo }: { title: string; lead: string; back: () => void; backTo?: string }) {
  const t = useT();
  return (
    <>
      <button type="button" className="cx-sx-back" onClick={back}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {backTo ?? t('setupParts.back')}
      </button>
      <h3 className="cx-sx-title">{title}</h3>
      <p className="cx-sx-lead">{lead}</p>
    </>
  );
}

/** Runs a change and says when it did not go; `busy` names what is being done. */
export function useChange(): {
  busy: string | null;
  said: { what: string; text: string } | null;
  run: (what: string, does: () => Promise<unknown>) => Promise<boolean>;
} {
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ what: string; text: string } | null>(null);
  const run = async (what: string, does: () => Promise<unknown>): Promise<boolean> => {
    setBusy(what);
    setSaid(null);
    try {
      await does();
      return true;
    } catch (err) {
      setSaid({ what, text: refused(err) });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, said, run };
}

/** A number typed in, or undefined for empty or nonsense. */
export function numberOf(text: string): number | undefined {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Where a sleeve would stand, each its mark: a service's own, in black and white, so no brand's
 * colour stands beside the sleeves; what has none of its own, the glyph of its kind.
 */
export function brand(file: string): ReactNode {
  return <img src={`${import.meta.env.BASE_URL}providers/${file}.svg`} alt="" />;
}

/**
 * One thing that is set up, as Home's rows: its mark where a sleeve stands, what it is, and quieter
 * when off. A row that opens something is a button; a row that only says what there is, not. What
 * a row does itself (a switch, a sign-in) stands at its right, beside the row and not in it.
 */
export function SetupRow({
  mark,
  name,
  line,
  on,
  act,
  onClick,
  style,
  title,
}: {
  mark: ReactNode;
  name: string;
  line: string;
  on: boolean;
  act?: ReactNode;
  onClick?: (() => void) | undefined;
  style?: CSSProperties | undefined;
  /** What a press does, said on hover; configuring it, unless said otherwise. */
  title?: string | undefined;
}) {
  const t = useT();
  const inner = (
    <>
      <span className="cx-upnext-art cx-setup-mark" aria-hidden="true">
        {mark}
      </span>
      <span className="cx-upnext-txt">
        <span className="cx-upnext-title">{name}</span>
        <i className="cx-upnext-artist">{line}</i>
      </span>
    </>
  );
  return (
    <li className={act ? 'cx-setup-switched' : undefined} style={style}>
      {onClick ? (
        <button type="button" className="cx-upnext-item" data-off={!on || undefined} onClick={onClick} title={title ?? t('setupParts.configure', { name })}>
          {inner}
        </button>
      ) : (
        <div className="cx-upnext-item" data-off={!on || undefined} data-still>
          {inner}
        </div>
      )}
      {act}
    </li>
  );
}
