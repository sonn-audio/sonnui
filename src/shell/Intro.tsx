/**
 * The splash: the mark comes home.
 *
 * It is the connecting phase, not a title card. The event stream takes a beat to open, and a player
 * that shows an empty shell for that beat looks broken in a way that a mark on a black field does
 * not. So the mark draws its roofline and its bars move as a level meter while the server is asked.
 * That is the whole of the waiting: the brand, and nothing beside it that would only come and go.
 * A line under it said what the house was doing, and it left again a second later, the one thing
 * here that went nowhere. Only a server that keeps silent gets a word, "connecting", and that one
 * leaves because what it says has ended.
 *
 * Then it does what every other thing in this player does when it stays while the screen changes:
 * it goes to where it lives. The lockup here is the top line's brand, four times the size, so one
 * uniform scale lands it exactly on the real one; from there the two hairlines of the frame draw
 * themselves, the one under the top line and the one over the bar, and the app comes up behind
 * them. On a phone the mark flies to the header's mark and the rule above the tabs is the one
 * that draws. Nothing here is decoration that leaves: the mark
 * that was in the middle is the mark that is in the corner afterwards.
 *
 * What comes into that frame on a desk is Home's record, lit from its own sleeve (`homeArrival`).
 *
 * The arrival is run from here (`leaving`), with the app already rendered underneath, and reports
 * `onGone` when the last of it has cleared. Where there is nowhere to land (the frame folded away,
 * a system asking for less motion) it dissolves, and that is all.
 *
 * Signing in is this splash standing still (`asking`). The mark rises a little and its meter comes
 * to rest, because the house is waiting for you and not working; under it the name, the password
 * and one button. While the server checks them the meter runs again. Once in, nothing new happens:
 * the form goes and the mark comes home as it always does, so the sign-in is a pause in the arrival
 * rather than a screen of its own.
 *
 * Whose house it opens to is said here as well (`who`): under the mark, a welcome. It does not fly:
 * before the mark goes home it dims, and the top line says the rest on its own
 * once the frame stands (`.cx-top-you` in `app.css`). A sign-in ends the same way, and the welcome
 * grows out of the form: the name stays where it was typed, the rest of the form goes, and
 * "Welcome," comes up before the name. It is read, and then it all goes home.
 *
 * Back from the sign-in at Home Assistant, what is said there is that the server connects to it, and
 * then that it has.
 *
 * After an update that started the player again, the mark stands here already (`standing`, see
 * `Updating`): what became of it is said where the welcome is, and then it goes home as always.
 */
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useT } from '@/i18n';
import { UiWord } from '@/components/UiWord';
import { arriveHome } from '@/shell/homeArrival';

/** The sleeve's own curve and time (`coverMorph`): this is the same gesture. */
export const EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)';
export const FLIGHT_MS = 760;
/** How the rules draw: off at once, arriving without a stop. */
const DRAW = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
/**
 * The frame is drawn, then stood in, then filled.
 *
 * The rules start as the mark is all but home (its curve has it nine tenths of the way after a
 * third of its time), the upper one first, from under the mark. When they are as good as drawn the
 * frame itself comes up: the line the mark landed in and the bar under the lower rule. The page comes last, a beat behind, inside a frame
 * that already stands. Each waits for the one before to be nearly there and no longer: with the
 * page coming up under half-drawn lines the two read as arriving together and nothing was drawn,
 * and with every step waiting for the last to finish, the start was a wait.
 * The lines stay bright until the page stands, and then sink back into the hairlines they traced.
 * Only then does the frame say where you are: the word of the place you are in turns white and its
 * lit stretch is drawn (`html[data-arrived]` in `app.css`), so nothing is lit under a rule that is
 * still dimming.
 */
const RULE_TOP = { at: 250, ms: 620 };
const RULE_FOOT = { at: 330, ms: 700 };
const FRAME = { at: 780, ms: 420 };
const FILL = { at: 960, ms: 640 };
/** The black over a Home that comes up by itself: its parts are dark still, so there is only the ground to clear. */
const HOME_FILL_MS = 260;
/**
 * A new server's first run comes up later still: the welcome has been read and has gone, the frame
 * stands empty a while, and only then does the first question come into it. An introduction, not a
 * page that was already there.
 */
const FRESH_FILL_LATE = 950;
/** And it comes up softly: the black lifts over twice the time, so the question surfaces rather than appears. */
const FRESH_FILL_MS = 1300;
/**
 * When the top line has come up far enough to be drawn on: the ring at its end draws itself from
 * here (`html[data-framed]` in `app.css`), the last stroke of the arrival but not one that waits for
 * the rest to have finished.
 */
const FRAMED_AT = FRAME.at + 200;
/**
 * An even curve for what comes up. The one it had left at once: half the black was gone after a
 * tenth of a second, so a fade read as a cut.
 */
export const CLEAR_EASE = 'cubic-bezier(0.42, 0, 0.36, 1)';
const DIM_MS = 600;
/** How long the server may keep silent before the wait says that it is one. */
const WAIT_WORD_MS = 2000;
/** How long a new server's welcome stands, from when it is there: it rises over a second, then is read for two. */
export const WELCOME_READ_MS = 3300;
/** How long the welcome takes to go. The mark waits for it: the welcome is gone before anything moves. */
const WELCOME_OUT_MS = 380;
/** The plain dissolve, where nothing flies. */
const DISSOLVE_MS = 640;

export function visible(element: Element | null): HTMLElement | null {
  if (!(element instanceof HTMLElement) && !(element instanceof SVGElement)) {
    return null;
  }
  const rect = element.getBoundingClientRect();
  return rect.width > 4 && rect.height > 4 && getComputedStyle(element).visibility !== 'hidden'
    ? (element as HTMLElement)
    : null;
}

/** The brand, large: the top line's own at `--k` times its size, so one scale lands it there and brings it back. */
export function Lockup() {
  return (
    <div className="intro-lockup" data-part="lockup">
      {/*
        The mark's own drawing, not `<Mark>`: each bar has to be addressable so it can keep its
        own time in the meter, and the roofline is stroked with a dash it draws away. The static
        mark has neither, and it is used in six calm places.
      */}
      <svg className="intro-mark" data-part="mark" viewBox="8 12 84 68" aria-hidden="true">
        <g>
          <rect x="20" y="63.1" width="2.17" height="5.78" rx="1.08" fillOpacity="0.4" />
          <rect x="25.78" y="59.5" width="2.17" height="13.01" rx="1.08" fillOpacity="0.6" />
          <rect x="31.57" y="61.66" width="2.17" height="8.67" rx="1.08" fillOpacity="0.8" />
          <rect x="37.35" y="58.05" width="2.17" height="15.9" rx="1.08" />
          <rect x="46.03" y="56.6" width="2.89" height="18.8" rx="1.45" />
          <rect x="54.69" y="58.05" width="2.17" height="15.9" rx="1.08" />
          <rect x="60.48" y="60.94" width="2.17" height="10.12" rx="1.08" fillOpacity="0.9" />
          <rect x="66.26" y="58.77" width="2.17" height="14.46" rx="1.08" fillOpacity="0.8" />
          <rect x="72.05" y="62.38" width="2.17" height="7.23" rx="1.08" fillOpacity="0.7" />
          <rect x="77.83" y="63.83" width="2.17" height="4.34" rx="1.08" fillOpacity="0.6" />
        </g>
        <path className="intro-roof" d="M14 46 L50 18 L86 46" />
      </svg>
      <span className="intro-word" data-part="word">
        Sonn
        <UiWord />
      </span>
    </div>
  );
}

export function Intro({
  leaving,
  onGone,
  vt = false,
  asking = false,
  onSignIn,
  who = null,
  fresh = false,
  loxone = false,
  standing = false,
  words,
  named = false,
}: {
  /** The server has answered (or been given up on): go home. */
  leaving: boolean;
  onGone: () => void;
  vt?: boolean;
  /** The server wants to know who this is before the player opens. */
  asking?: boolean;
  /** Tries a name and a password: null when they open the house, else the sentence to show. */
  onSignIn?: (username: string, password: string) => Promise<string | null>;
  /** Who it opens to, once the server has said; null on a server without accounts. */
  who?: string | null;
  /** A new server, about to be set up: it is welcomed to Sonn, and its first question comes later. */
  fresh?: boolean;
  /** Integrated with Loxone: the door asks for a Loxone user account. */
  loxone?: boolean;
  /** The mark stood here already when the page was loaded (`Updating`): it is not drawn again. */
  standing?: boolean;
  /** What is said under the mark instead of the welcome: what became of an update, or of Home Assistant. */
  words?: ReactNode;
  /** Those words say what is waited for, so the wait gets no word of its own. */
  named?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const t = useT();
  const gone = useRef(onGone);
  gone.current = onGone;

  /* A timer and not a delayed animation: a system that asks for less motion drops the delay, and
     the word then stood there from the first frame for a server that had answered at once. */
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    // Once the mark is on its way there is no wait left to name; a word already up leaves with it.
    // Nor while it asks who this is: then the wait is someone else's. A new server's welcome is
    // being read, not waited through: the word comes only once that time is up as well.
    if (leaving || asking) {
      return;
    }
    const timer = window.setTimeout(() => setWaited(true), WAIT_WORD_MS + (fresh ? WELCOME_READ_MS : 0));
    return () => window.clearTimeout(timer);
  }, [leaving, asking, fresh]);

  const [busy, setBusy] = useState(false);

  /*
   * Signed in just now: the name that was typed stays where it was typed and becomes the welcome.
   * The welcome is laid over the name's line, its name exactly on the typed one, while the form
   * fades from under it; then the name moves aside to where it stands in the sentence and
   * "Welcome," comes up before it.
   */
  const welcomeRow = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = welcomeRow.current;
    const field = root.current?.querySelector('.intro-door input[name="username"]');
    const hello = row?.querySelector('.intro-you-hello');
    const name = row?.querySelector('.intro-you');
    if (!asking || !who || !row || !field || !hello || !name || typeof row.animate !== 'function') {
      return undefined;
    }
    const line = field.getBoundingClientRect();
    row.style.top = `${line.top + line.height / 2 - row.getBoundingClientRect().height / 2}px`;
    const shift = (name.getBoundingClientRect().left - hello.getBoundingClientRect().left) / 2;
    const timing = { duration: 640, delay: 220, easing: EASE, fill: 'both' as const };
    const moves = [
      name.animate([{ translate: `${-shift}px 0` }, { translate: '0 0' }], timing),
      hello.animate([{ opacity: 0, translate: `${-shift}px 0` }, { opacity: 1, translate: '0 0' }], timing),
    ];
    return () => moves.forEach((move) => move.cancel());
  }, [asking, who]);

  useEffect(() => {
    const layer = root.current;
    if (!leaving || !layer) {
      return;
    }
    const part = <T extends Element>(name: string): T | null => layer.querySelector<T>(`[data-part="${name}"]`);
    const black = part<HTMLElement>('black');
    const blackTop = part<HTMLElement>('black-top');
    const blackFoot = part<HTMLElement>('black-foot');
    const lockup = part<HTMLElement>('lockup');
    const mark = part<SVGElement>('mark');
    const word = part<HTMLElement>('word');
    const line = part<HTMLElement>('wait');
    const ruleTop = part<HTMLElement>('rule-top');
    const ruleFoot = part<HTMLElement>('rule-foot');
    const welcome = part<HTMLElement>('welcome');

    const running: Animation[] = [];
    /* Everything of the arrival starts this much later: the time the welcome takes to go. */
    let lead = 0;
    const run = (element: Element | null, frames: Keyframe[], options: KeyframeAnimationOptions): void => {
      if (element && typeof element.animate === 'function') {
        running.push(element.animate(frames, { fill: 'both', ...options, delay: Number(options.delay ?? 0) + lead }));
      }
    };

    const desk = visible(document.querySelector('.cx-top-mark'));
    const target = desk ?? visible(document.querySelector('.cx-brand-mark'));
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let total = DISSOLVE_MS;
    let callOff: (() => void) | null = null;

    if (calm || !target || !lockup || !mark || typeof lockup.animate !== 'function') {
      run(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: DISSOLVE_MS, easing: 'ease' });
    } else {
      // The welcome has been said: it goes first, and only then does the mark set off. Leaving
      // together, the mark's flight pulled the eye away from a line still being read.
      if (welcome) {
        run(welcome, [{ opacity: 1 }, { opacity: 0 }], { duration: WELCOME_OUT_MS, easing: 'ease' });
        lead = WELCOME_OUT_MS;
      }

      // The word, if the wait was long enough to show it, goes; the meter comes to rest as the drawn mark.
      run(line, [{ opacity: getComputedStyle(line ?? layer).opacity }, { opacity: 0 }], { duration: 220, easing: 'ease' });
      for (const bar of Array.from(mark.querySelectorAll('rect'))) {
        const now = getComputedStyle(bar);
        run(bar, [{ transform: now.transform, opacity: now.opacity }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'ease-out' });
      }

      // One uniform scale that puts this mark on that one; the word rides along and lands on the
      // top line's word, because the lockup is that brand at another size.
      const from = lockup.getBoundingClientRect();
      const own = mark.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const scale = to.width / own.width;
      const dx = to.left - from.left - (own.left - from.left) * scale;
      const dy = to.top - from.top - (own.top - from.top) * scale;
      lockup.style.transformOrigin = '0 0';
      run(lockup, [{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }], { duration: FLIGHT_MS, easing: EASE });

      // A narrow top line has the mark alone: the word has nowhere to land there.
      if (!visible(document.querySelector('.cx-top-word'))) {
        run(word, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease' });
      }

      // The frame, drawn from where the mark lands: the top line's rule across, then the bar's.
      const top = desk ? document.querySelector('.cx-top')?.getBoundingClientRect() : null;
      const foot = (visible(document.querySelector('.cx-pbar')) ?? visible(document.querySelector('.cx-bnav')))?.getBoundingClientRect();
      const fill = FILL.at + (fresh ? FRESH_FILL_LATE : 0);
      if (desk && !fresh) {
        callOff = arriveHome(FILL.at + lead);
      }
      const fillMs = fresh ? FRESH_FILL_MS : FILL.ms;
      const dim = { duration: DIM_MS, delay: fill + fillMs, easing: 'ease' };
      if (top && ruleTop) {
        Object.assign(ruleTop.style, { top: `${top.bottom - 1}px`, display: 'block' });
        run(ruleTop, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: RULE_TOP.ms, delay: RULE_TOP.at, easing: DRAW });
        run(ruleTop, [{ opacity: 1 }, { opacity: 0 }], dim);
      }
      if (foot && ruleFoot) {
        Object.assign(ruleFoot.style, { top: `${foot.top}px`, display: 'block' });
        run(ruleFoot, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: RULE_FOOT.ms, delay: RULE_FOOT.at, easing: DRAW });
        run(ruleFoot, [{ opacity: 1 }, { opacity: 0 }], dim);
      }

      /*
       * The black, cut along the rules: over the top line, under the lower rule, and what is left
       * over the page. The cuts lie under the rules themselves. Without a frame to cut along it stays whole.
       */
      const all = layer.getBoundingClientRect();
      const edgeTop = top ? top.bottom : 0;
      const edgeFoot = foot ? foot.top : all.height;
      if (black && (top || foot)) {
        black.style.clipPath = `inset(${edgeTop}px 0 ${Math.max(0, all.height - edgeFoot)}px 0)`;
      }
      if (top && blackTop) {
        Object.assign(blackTop.style, { top: '0', height: `${edgeTop}px`, display: 'block' });
      }
      if (foot && blackFoot) {
        Object.assign(blackFoot.style, { top: `${edgeFoot}px`, bottom: '0', display: 'block' });
      }

      // The frame comes up first, and this copy of the brand gives way to the one it stands on; then the page.
      const up = [{ opacity: 1 }, { opacity: 0 }];
      run(blackTop, up, { duration: FRAME.ms, delay: FRAME.at, easing: CLEAR_EASE });
      run(blackFoot, up, { duration: FRAME.ms, delay: FRAME.at, easing: CLEAR_EASE });
      run(lockup, up, { duration: 300, delay: FRAME.at + FRAME.ms - 250, easing: 'ease' });
      run(black, up, { duration: callOff ? HOME_FILL_MS : fillMs, delay: fill, easing: CLEAR_EASE });
      total = fill + fillMs + DIM_MS;
    }

    const framed = window.setTimeout(() => {
      document.documentElement.dataset.framed = '';
    }, total === DISSOLVE_MS ? 0 : FRAMED_AT + lead);
    /* Home's own movement runs on after the splash has gone; only a splash called off takes it along. */
    let over = false;
    const done = window.setTimeout(() => {
      over = true;
      gone.current();
    }, total + lead + 40);
    return () => {
      window.clearTimeout(framed);
      window.clearTimeout(done);
      if (!over) {
        callOff?.();
      }
      for (const animation of running) {
        animation.cancel();
      }
    };
  }, [leaving]);

  return (
    <div
      className="intro"
      ref={root}
      data-leaving={leaving || undefined}
      data-vt={vt || undefined}
      data-asking={asking || undefined}
      data-busy={busy || undefined}
      data-in={(asking && who) || undefined}
      data-standing={standing || undefined}
    >
      <div className="intro-black" data-part="black" />
      <div className="intro-black-cut" data-part="black-top" />
      <div className="intro-black-cut" data-part="black-foot" />
      <i className="intro-rule" data-part="rule-top" aria-hidden="true" />
      <i className="intro-rule" data-part="rule-foot" aria-hidden="true" />

      <Lockup />

      {asking && onSignIn && <Door onSignIn={onSignIn} busy={busy} setBusy={setBusy} loxone={loxone} />}

      {/* Whose house: a welcome under the mark, back for a session that was there, plain after a
          sign-in. */}
      {words && !asking ? words : who && (
        <div className="intro-you-row" data-part="welcome" role="status" ref={welcomeRow}>
          <span className="intro-you-hello">{t(asking ? 'intro.welcome' : 'intro.welcomeBack')}</span>
          <span className="intro-you">{who}</span>
        </div>
      )}
      {/* A new server: welcomed to Sonn before anything is asked of it. */}
      {!who && fresh && (
        <div className="intro-you-row" data-part="welcome" role="status">
          <span className="intro-you-hello">{t('intro.welcomeTo')}</span>
          <span className="intro-you">Sonn</span>
        </div>
      )}

      {/* Only a wait that has become one says so. */}
      {waited && !asking && !named && (
        <div className="intro-wait" data-part="wait" role="status">
          {t('intro.connecting')}
        </div>
      )}
    </div>
  );
}

/**
 * The name, the password, and the way in.
 *
 * Two lines in the welcome's own type, centred as it is, each saying in grey what goes on it: no
 * labels over them and no button under them, so the name is typed where the welcome will say it
 * (`Intro`'s `who`). The way in is an arrow at the end of the password's line.
 *
 * A real form, so a browser offers the saved password and Enter signs in. What it says when the
 * answer is no stands where the hint stood, in the same quiet type: a wrong password is a thing
 * that happens, not an alarm, so nothing turns red and nothing shakes. The password is cleared and
 * the cursor put back in it, which is where the next try begins.
 */
function Door({
  onSignIn,
  busy,
  setBusy,
  loxone,
}: {
  onSignIn: (username: string, password: string) => Promise<string | null>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  loxone: boolean;
}) {
  const t = useT();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [refusals, setRefusals] = useState(0);
  const secret = useRef<HTMLInputElement>(null);
  const ready = username.trim() !== '' && password !== '' && !busy;

  // After the field is enabled again, not in the same breath: a disabled field takes no cursor.
  useEffect(() => {
    if (refusals > 0) {
      secret.current?.focus();
    }
  }, [refusals]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) {
      return;
    }
    setBusy(true);
    const refused = await onSignIn(username.trim(), password);
    if (refused !== null) {
      setBusy(false);
      setSaid(refused);
      setPassword('');
      setRefusals((count) => count + 1);
    }
    // In: the splash leaves from here, with the meter still running as it does while connecting.
  };

  /*
   * The field says whose name it asks for, so nothing under the form has to: a Miniserver's server
   * takes a Loxone user, any other the account made here. The line under it is for what the server
   * says back.
   */
  const who = t(loxone ? 'intro.loxoneUserPlaceholder' : 'intro.namePlaceholder');
  return (
    <form className="intro-door" onSubmit={submit} aria-label={t('intro.signIn')}>
      <div className="intro-field">
        <input
          className="intro-input"
          name="username"
          aria-label={t(loxone ? 'intro.loxoneUser' : 'intro.name')}
          placeholder={who}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          disabled={busy}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>
      <div className="intro-field intro-secret">
        <input
          ref={secret}
          className="intro-input"
          name="password"
          type="password"
          aria-label={t('intro.password')}
          placeholder={t('intro.passwordPlaceholder')}
          autoComplete="current-password"
          disabled={busy}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {/* At the end of the last line, where the hand already is: grey until there is something to
            send, then the white of every first action in the player. */}
        <button className="intro-go" type="submit" disabled={!ready} aria-label={t('intro.signIn')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
      {said !== null && (
        <span className="intro-note" data-said role="alert">
          {said}
        </span>
      )}
    </form>
  );
}
