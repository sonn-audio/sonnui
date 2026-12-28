/**
 * A new server's first run, as Home.
 *
 * Nobody has set the server up, so there is no house to show yet and nothing to sign in to. Home
 * asks instead, in Home's own shape: the question where the greeting stands, the answers where the
 * rooms will stand, and under them what to do or the line that says what follows.
 *
 *  - **Welcome.** What Sonn is, in a few lines, and the one way on: set it up. Restoring a backup
 *    exported before is a line under it, for whoever moves from another Sonn instance. A backup
 *    that sets the server up ends the first run at the door (`Root`); one whose accounts could not
 *    come along, because another installation sealed their passwords, goes on to a new account,
 *    and says so.
 *  - **Multiroom or music server.** Rooms made here with speakers in them, which Sonn plays; or apps
 *    and devices connected to Sonn, which play its music themselves. Each answer says what it means
 *    and what comes next. Both is multiroom: apps and devices connect beside the rooms at any time.
 *  - **Where the rooms come from.** Managed from Sonn, or Loxone integrated: the Miniserver pairs and
 *    pushes its config, so the rooms made in Loxone Config come to Sonn. First-class, never a
 *    condition, so it is the second answer of the second question and not the first thing a new
 *    server asks.
 *  - **Loxone.** The Loxone side starts and the server shows up in Loxone Config under its serial. One
 *    line says how the pairing stands, over what to do there (`Pairing`): awaiting, completed, then
 *    how many rooms the Miniserver's config brought. If it is slow to come, the page says the one
 *    thing that keeps it away. A moment after the rooms the first run is over, and ends at the door
 *    (`Root`), where a Loxone user signs in as anywhere else.
 *  - **An account.** The other two answers end with the first account, which signs in at once.
 *
 * The ways in and the music are not asked here: Home has them, set up as everything else is.
 *
 * Every step but the first and the door says where it is (`2 of 3`) and goes back, with Escape as
 * well; going back from the wait stops the Loxone side again, so the server is as new as it was.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { ApiZoneState } from '@/api/types';
import { swap } from '@/art/movement';
import { PairSteps, roomCount, useArrival, useSlowPairing } from '@/art/setup/Arrival';
import { useFirstRun, type FirstRun as Run } from '@/state/FirstRunContext';

type Step = 'welcome' | 'use' | 'from' | 'account' | 'loxone';
type Path = 'rooms' | 'loxone' | 'apps' | 'restored';

/** Where the answers so far have led, said above the question. */
const PATH: Record<Path, string> = {
  rooms: 'Multiroom',
  loxone: 'Multiroom · Loxone integrated',
  apps: 'Music server',
  restored: 'Restored',
};

/** `anna, kids and radio` */
function names(list: string[]): string {
  return new Intl.ListFormat('en', { type: 'conjunction' }).format(list);
}

/** A press this soon after a step came is the second half of the press that brought it. */
const SETTLE_MS = 450;

/** The way forward: here, and after the word that takes a step in configure (`Configure`). */
export function Arrow({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/**
 * The answers side by side, each a title, a line on what it means, and what comes after it. One
 * answer alone is the way on rather than a choice: it stands lit, its arrow after its title.
 */
function Picks({ picks, busy, settled }: { picks: { name: string; say: string; next: string; pick: () => void }[]; busy: boolean; settled: () => boolean }) {
  return (
    <div className="cx-first-picks" data-one={picks.length === 1 || undefined}>
      {picks.map((item) => (
        <button type="button" className="cx-first-pick" key={item.name} onClick={() => settled() && item.pick()} disabled={busy}>
          <b>
            {item.name}
            <Arrow />
          </b>
          <span>{item.say}</span>
          <small className="mono">{item.next}</small>
        </button>
      ))}
    </div>
  );
}

/** A new name and password, and the round to send them: the door's, on Home's line. */
function Account({ onSend }: { onSend: (username: string, password: string) => Promise<string | null> }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const ready = username.trim() !== '' && password !== '' && !busy;
  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setSaid(null);
    const refused = await onSend(username.trim(), password);
    // Accepted, the first run is over and this goes with it.
    if (refused) {
      setSaid(refused);
      setBusy(false);
    }
  };
  return (
    <form className="cx-first-form" onSubmit={(event) => void send(event)} data-busy={busy || undefined}>
      <input
        className="cx-first-input"
        name="username"
        aria-label="Name"
        placeholder="name"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
        value={username}
        disabled={busy}
        onChange={(event) => setUsername(event.target.value)}
      />
      {/* There is one password and no second to repeat it, so it can be read before it is sent. */}
      <span className="cx-first-secret">
        <input
          className="cx-first-input"
          name="password"
          type={shown ? 'text' : 'password'}
          aria-label="Password"
          placeholder="password"
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={password}
          disabled={busy}
          onChange={(event) => setPassword(event.target.value)}
        />
        {password !== '' && (
          <button type="button" className="cx-home-lbl mono" data-act onClick={() => setShown(!shown)} aria-pressed={shown}>
            {shown ? 'hide' : 'show'}
          </button>
        )}
      </span>
      <button className="cx-first-go" type="submit" disabled={!ready} aria-label="Make the account">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </button>
      {said && (
        <p className="cx-first-said" role="alert">
          {said}
        </p>
      )}
    </form>
  );
}

export function FirstRun({ zones }: { zones: ApiZoneState[] }) {
  const run = useFirstRun();
  const paired = run?.paired ?? null;
  const here = new Set(zones.map((zone) => zone.id));
  /* Paired, the wait holds until the rooms it brought are here as well, then moves into them. */
  const { waiting } = useArrival(!paired || paired.devices.some((device) => device.rooms.some((id) => !here.has(id))));
  if (!run) return null;
  // A restore that leaves the server new starts the questions again, from what it brought.
  return waiting ? <Asking key={run.restored ? 'restored' : 'new'} run={run} /> : <Arrived run={run} zones={zones} />;
}

/** How long `Pairing completed` stands before the rooms it brought are counted. */
const COMPLETED_MS = 1300;

/** How long the pairing stands done, completed and counted, before the door. */
const ARRIVED_MS = COMPLETED_MS + 2200;

/**
 * How the pairing stands, in one line over what to do in Loxone Config: awaiting, then completed,
 * then the rooms the Miniserver's config brought (`rooms`, once they are here). Done, the steps have
 * been followed and step back.
 */
function Pairing({ serial, slow, rooms }: { serial: string; slow: boolean; rooms: 'awaiting' | 'paired' | number }) {
  const [counted, setCounted] = useState(false);
  useEffect(() => {
    if (typeof rooms !== 'number') return undefined;
    const timer = window.setTimeout(() => setCounted(true), COMPLETED_MS);
    return () => window.clearTimeout(timer);
  }, [rooms]);
  const done = rooms !== 'awaiting';
  const state =
    rooms === 'awaiting'
      ? 'Awaiting pairing'
      : typeof rooms === 'number' && counted
        ? rooms === 0
          ? 'No rooms in its config'
          : `${roomCount(rooms)} received`
        : 'Pairing completed';
  return (
    /* What to do, then what comes of it: the wait is where the steps lead, not a line over them. */
    <div className="cx-first-pair" data-done={done || undefined}>
      <PairSteps serial={serial} />
      {slow && !done && <p className="cx-first-foot">Not in the search? Loxone Config only finds servers on the Miniserver&rsquo;s own network.</p>}
      <p className="cx-first-pair-state" role="status">
        <i aria-hidden="true" />
        <span key={state}>{state}</span>
      </p>
    </div>
  );
}

/**
 * The Miniserver has paired and its rooms are here: the pairing done and counted, and a moment later
 * the first run is over, at the door.
 */
function Arrived({ run, zones }: { run: Run; zones: ApiZoneState[] }) {
  useEffect(() => {
    const timer = window.setTimeout(run.toDoor, ARRIVED_MS);
    return () => window.clearTimeout(timer);
  }, [run.toDoor]);
  const here = new Set(zones.map((zone) => zone.id));
  const count = (run.paired?.devices ?? []).reduce((sum, device) => sum + device.rooms.filter((id) => here.has(id)).length, 0);
  return (
    <div className="cx-home cx-first" data-step="loxone">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-first-crumb">
            <span className="cx-home-lbl mono">{`${PATH.loxone} · 3 of 3`}</span>
          </span>
          <h1 className="cx-home-greet">Add it in Loxone Config.</h1>
        </div>
      </header>
      <div className="cx-first-body">
        <Pairing serial={run.setup?.serial || run.paired?.devices[0]?.serial || ''} slow={false} rooms={count} />
      </div>
    </div>
  );
}

function Asking({ run }: { run: Run }) {
  /*
   * A page opened again while the server waits for its Miniserver comes back to the wait; one opened
   * once it has paired, to the wait its rooms are about to leave.
   */
  const pairing = run.setup?.loxone === true || run.paired !== null;
  const [step, setStepNow] = useState<Step>(pairing ? 'loxone' : run.restored ? 'account' : 'welcome');
  const [path, setPath] = useState<Path>(pairing ? 'loxone' : run.restored ? 'restored' : 'rooms');
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const slow = useSlowPairing(step === 'loxone' && run.paired === null);
  const cameAt = useRef(0);
  const settled = (): boolean => Date.now() - cameAt.current > SETTLE_MS;
  const go = (next: Step): void => {
    setSaid(null);
    cameAt.current = Date.now();
    swap(() => setStepNow(next), 'inner');
  };
  const loxone = async (enabled: boolean): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const refused = await run.connectLoxone(enabled);
    setBusy(false);
    if (refused) {
      setSaid(refused);
      return;
    }
    go(enabled ? 'loxone' : 'from');
  };
  const restore = async (chosen: File): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const refused = await run.restore(chosen);
    // Accepted, the page starts again or the questions do: this one is gone either way.
    if (refused) {
      setSaid(refused);
      setBusy(false);
    }
  };
  /* Paired, there is no way back: the rooms are on their way in. */
  const back: (() => void) | null =
    step === 'welcome' || (step === 'account' && path === 'restored') || run.paired !== null
      ? null
      : step === 'use'
        ? () => go('welcome')
        : step === 'loxone'
          ? () => void loxone(false)
          : step === 'account' && path === 'rooms'
            ? () => go('from')
            : () => go('use');

  /* Escape goes back, but not out of a field being typed in. */
  useEffect(() => {
    if (!back || busy) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (event.key !== 'Escape' || target?.closest('input, textarea')) return;
      event.preventDefault();
      back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let label: string;
  let title: string;
  let lead: string | null = null;
  let body: ReactNode;
  let foot: ReactNode = null;
  if (step === 'welcome') {
    label = `New · Sonn on ${window.location.hostname}`;
    title = 'Let’s set up your Sonn.';
    lead =
      'Sonn brings your music together in one place: your own library, radio and the services you subscribe to. It can play that music itself, in the rooms of your house, or serve it to the apps and devices you already have.';
    body = (
      <>
        <Picks
          busy={busy}
          settled={settled}
          picks={[
            {
              name: 'Set it up',
              say: 'Start fresh. Choose how Sonn plays, then make your account or bring in your Loxone rooms.',
              next: 'Next · how you will use it',
              pick: () => go('use'),
            },
          ]}
        />
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = '';
            if (chosen) void restore(chosen);
          }}
        />
      </>
    );
    foot = (
      <>
        Moving from another Sonn instance?{' '}
        <button type="button" className="cx-first-link" onClick={() => settled() && file.current?.click()} disabled={busy}>
          {busy ? 'Restoring the backup' : 'Restore a backup'}
        </button>
        {busy ? '…' : ' instead.'}
      </>
    );
  } else if (step === 'use') {
    label = 'Set up';
    title = 'How will you use Sonn?';
    body = (
      <Picks
        busy={busy}
        settled={settled}
        picks={[
          {
            name: 'Multiroom',
            say: 'You make rooms and give each its speakers. Sonn plays in them, a room on its own or several together, started from here, Spotify, AirPlay or your home automation.',
            next: 'Next · where the rooms come from',
            pick: () => {
              setPath('rooms');
              go('from');
            },
          },
          {
            name: 'Music server',
            say: 'You connect apps and devices to Sonn. It holds the music, and they play it themselves: anything that speaks DLNA, Subsonic or Jellyfin.',
            next: 'Next · your account',
            pick: () => {
              setPath('apps');
              go('account');
            },
          },
        ]}
      />
    );
    foot = 'Both? Choose multiroom: apps and devices connect beside the rooms, now or later.';
  } else if (step === 'from') {
    label = `${PATH.rooms} · 2 of 3`;
    title = 'Where do the rooms come from?';
    body = (
      <Picks
        busy={busy}
        settled={settled}
        picks={[
          {
            name: 'Managed from Sonn',
            say: 'You make each room here and give it its speakers.',
            next: 'Next · your account',
            pick: () => {
              setPath('rooms');
              go('account');
            },
          },
          {
            name: 'Loxone integrated',
            say: 'Your Miniserver pairs with Sonn and pushes its config: the rooms you make in Loxone Config come to Sonn.',
            next: 'Next · pair in Loxone Config',
            pick: () => {
              setPath('loxone');
              void loxone(true);
            },
          },
        ]}
      />
    );
  } else if (step === 'account') {
    label = path === 'restored' ? PATH.restored : path === 'rooms' ? `${PATH.rooms} · 3 of 3` : `${PATH.apps} · 2 of 2`;
    title = 'Make your account.';
    body = (
      <div className="cx-first-next">
        <Account onSend={run.makeAccount} />
      </div>
    );
    foot =
      path === 'restored' ? (
        <>
          {run.restored && run.restored.length > 0
            ? `The backup's ${run.restored.length === 1 ? 'account' : 'accounts'}, ${names(run.restored)}, ${run.restored.length === 1 ? 'was' : 'were'} sealed by the server that exported it and cannot sign in here. `
            : 'The backup holds no account to sign in with. '}
          A name of letters, digits, dots, dashes or underscores; it is what you sign in with from now on.
        </>
      ) : (
        <>
          A name of letters, digits, dots, dashes or underscores. It is what you sign in with from now on.
          {path === 'rooms' ? ' Then Home, where you add the rooms and your music.' : ' Then Home, where you open Sonn to your apps and devices and bring in your music.'}
        </>
      );
  } else {
    label = `${PATH.loxone} · 3 of 3`;
    title = 'Add it in Loxone Config.';
    const serial = run.setup?.serial || run.paired?.devices[0]?.serial || '';
    body = <Pairing serial={serial} slow={slow} rooms={run.paired ? 'paired' : 'awaiting'} />;
  }

  return (
    <div className="cx-home cx-first" data-step={step}>
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <span className="cx-first-crumb">
            {back && (
              <button type="button" className="cx-home-lbl mono" data-act onClick={back} disabled={busy}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 12H5M11 6l-6 6 6 6" />
                </svg>
                back
              </button>
            )}
            <span className="cx-home-lbl mono">{label}</span>
          </span>
          <h1 className="cx-home-greet">{title}</h1>
          {lead && <p className="cx-first-lead">{lead}</p>}
        </div>
      </header>
      <div className="cx-first-body">
        {body}
        <div className="cx-first-after">
          {said && (
            <p className="cx-first-said" role="alert">
              {said}
            </p>
          )}
          {foot && <p className="cx-first-foot">{foot}</p>}
        </div>
      </div>
    </div>
  );
}
