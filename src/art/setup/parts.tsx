/**
 * The pieces every setting is made of, on the panel's own rows (`art/settings/Panel.tsx`): a row of
 * two lines, what it is and a word on it, with at its right a switch, a value or a word that does
 * something; a choice that opens under its row; a field; the name over a few rows; and the head of
 * a page opened from a row, with the way back.
 *
 * Nothing is coloured for a state; the words say it, and green is kept for a verdict.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { refused } from '@/art/FirstMusic';
import { Item } from '@/art/settings/Panel';
import { useT } from '@/i18n';

export { refused };

/** A row: its name with a word under it, what it does at the right, and what opens under it. */
export function Row({
  lead,
  name,
  note,
  on,
  big,
  act,
  value,
  onOpen,
  expanded,
  disabled,
  children,
}: {
  /** What stands before its name: a sound's play. */
  lead?: ReactNode;
  name: ReactNode;
  note?: ReactNode;
  /** Switched off: its name a shade quieter. Left out, the row only says what there is. */
  on?: boolean;
  /** The row a page is about: the speaker itself. */
  big?: boolean;
  act?: ReactNode;
  /** How it stands now, at the right. */
  value?: ReactNode;
  /** The row is pressed itself: it opens a page, or, with `expanded`, what is under it. */
  onOpen?: (() => void) | undefined;
  expanded?: boolean | undefined;
  disabled?: boolean | undefined;
  children?: ReactNode;
}) {
  return (
    <Item lead={lead} name={name} desc={note} control={act} value={value} onOpen={onOpen} expanded={expanded} disabled={disabled} off={on === false} big={big}>
      {children}
    </Item>
  );
}

/** The word that does it. Busy, a breathing dot stands before it. */
export function Act({
  children,
  onClick,
  busy,
  disabled,
  title,
  expanded,
  quiet,
}: {
  children: ReactNode;
  onClick: () => void;
  busy?: boolean | undefined;
  disabled?: boolean | undefined;
  title?: string | undefined;
  expanded?: boolean | undefined;
  /** One of many alike, or seldom wanted: it stands back until pointed at. */
  quiet?: boolean;
}) {
  return (
    <button type="button" className="cx-sx-btn" data-quiet={quiet || undefined} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined} title={title} aria-expanded={expanded}>
      {busy ? <i className="cx-first-dot" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/** More than one word at the right of a row. */
export function Acts({ children }: { children: ReactNode }) {
  return <span className="cx-sx-acts">{children}</span>;
}

/**
 * A switch, drawn as the player's slider: off, a hairline with its knob at the left; on, the knob at
 * the right and the line lit. While its change is on its way the knob breathes; one that cannot be changed now is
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
 * A row whose value is one of a few: its name, and at the right what it is now. Pressed, it opens
 * the ways under it. Saved as soon as one is pressed.
 */
export function ChoiceRow<T extends string>({
  name,
  options,
  value,
  onPick,
  busy,
  disabled,
  lead,
  big,
}: {
  name: string;
  options: Option<T>[];
  value: T | undefined;
  onPick: (value: T) => void | Promise<void>;
  busy?: boolean | undefined;
  disabled?: string | undefined;
  /** A line on what the ways mean, shown with them. */
  lead?: string | undefined;
  /** The row a page is about. */
  big?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const now = options.find((option) => option.value === value)?.label ?? value ?? '';
  return (
    <Item name={name} value={now} onOpen={() => setOpen((was) => !was)} expanded={open} busy={busy} disabled={Boolean(disabled)} title={disabled} big={big}>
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
    </Item>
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
  unit,
}: {
  name: string;
  value: string;
  onSave: (value: string) => void | Promise<void>;
  placeholder?: string;
  note?: string;
  type?: 'text' | 'number' | 'password';
  wide?: boolean;
  /** What a number counts, after it. */
  unit?: string;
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
    <Row
      name={name}
      note={note}
      act={
        unit ? (
          <label className="cx-sx-unit">
            {input}
            {unit}
          </label>
        ) : (
          input
        )
      }
    />
  );
}

/** The name over a few rows. */
export function Lbl({ children }: { children: ReactNode }) {
  return <span className="cx-sx-lbl">{children}</span>;
}

/** What is set about one subject: its name at the left, its rows beside it. */
export function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="cx-spk-part">
      <h4 className="cx-home-lbl mono">{name}</h4>
      <div className="cx-spk-rows">{children}</div>
    </section>
  );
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
