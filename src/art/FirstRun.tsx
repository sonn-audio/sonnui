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
 *  - **Where the rooms come from.** Managed from Sonn; Loxone integrated: the Miniserver pairs and
 *    pushes its config, so the rooms made in Loxone Config come to Sonn; or Home Assistant
 *    integrated: areas made there are the rooms. First-class, never a
 *    condition, so it is the second answer of the second question and not the first thing a new
 *    server asks.
 *  - **Loxone.** The Loxone side starts and the server shows up in Loxone Config under its serial. One
 *    line says how the pairing stands, over what to do there (`Pairing`): awaiting, completed, then
 *    how many rooms the Miniserver's config brought. If it is slow to come, the page says the one
 *    thing that keeps it away. A moment after the rooms the first run is over, and ends at the door
 *    (`Root`), where a Loxone user signs in as anywhere else.
 *  - **Home Assistant.** Which one, then its own sign-in in this page, then which of its areas are
 *    rooms. The server makes them media players there by itself, and only what that needs
 *    from its owner is asked. The page starts again on the way back and goes on where it was (`homeAssistantReturn`).
 *  - **An account.** The other answers end with the first account, which signs in at once.
 *
 * The ways in and the music are not asked here: Home has them, set up as everything else is.
 *
 * Every step but the first and the door says where it is (`2 of 3`) and goes back, with Escape as
 * well; going back from the wait stops the Loxone side again, so the server is as new as it was.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { ApiZoneState } from '@/api/types';
import { swap } from '@/art/movement';
import { HomeAssistantAreas, HomeAssistantFind, HomeAssistantJoining, homeAssistantRefusal, useHomeAssistant } from '@/art/setup/HomeAssistant';
import { Arrow, Picks } from '@/art/setup/Picks';
import { PairSteps, useArrival, useSlowPairing } from '@/art/setup/Arrival';
import { locale, t, useT } from '@/i18n';
import { homeAssistantReturn, homeAssistantReturned } from '@/state/homeAssistantReturn';
import { useFirstRun, type FirstRun as Run } from '@/state/FirstRunContext';

type Step = 'welcome' | 'use' | 'from' | 'account' | 'loxone' | 'homeassistant' | 'areas' | 'joining';
type Path = 'rooms' | 'loxone' | 'homeassistant' | 'apps' | 'restored';

/** Where the answers so far have led, said above the question, and how far along it is. */
function crumb(path: Path, step?: number, steps?: number): string {
  const said = t(`firstRun.path.${path}`);
  return step === undefined || steps === undefined ? said : t('firstRun.stepOf', { path: said, step, steps });
}

/** `anna, kids and radio` */
function names(list: string[]): string {
  return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(list);
}

/** A press this soon after a step came is the second half of the press that brought it. */
const SETTLE_MS = 450;

/** A new name and password, and the round to send them: the door's, on Home's line. */
function Account({ onSend }: { onSend: (username: string, password: string) => Promise<string | null> }) {
  const t = useT();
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
        aria-label={t('firstRun.form.name')}
        placeholder={t('firstRun.form.namePlaceholder')}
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
          aria-label={t('firstRun.form.password')}
          placeholder={t('firstRun.form.passwordPlaceholder')}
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
            {t(shown ? 'firstRun.form.hide' : 'firstRun.form.show')}
          </button>
        )}
      </span>
      <button className="cx-first-go" type="submit" disabled={!ready} aria-label={t('firstRun.form.make')}>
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
  const t = useT();
  const [counted, setCounted] = useState(false);
  useEffect(() => {
    if (typeof rooms !== 'number') return undefined;
    const timer = window.setTimeout(() => setCounted(true), COMPLETED_MS);
    return () => window.clearTimeout(timer);
  }, [rooms]);
  const done = rooms !== 'awaiting';
  /* Keyed by what it says, not how it is said, so a line comes up anew only when the pairing moves. */
  const stage = rooms === 'awaiting' ? 'awaiting' : typeof rooms === 'number' && counted ? `rooms-${rooms}` : 'completed';
  const state =
    rooms === 'awaiting'
      ? t('firstRun.pairing.awaiting')
      : typeof rooms === 'number' && counted
        ? rooms === 0
          ? t('firstRun.pairing.noRooms')
          : t('firstRun.pairing.received', { count: rooms })
        : t('firstRun.pairing.completed');
  return (
    /* What to do, then what comes of it: the wait is where the steps lead, not a line over them. */
    <div className="cx-first-pair" data-done={done || undefined}>
      <PairSteps serial={serial} />
      {slow && !done && <p className="cx-first-foot">{t('firstRun.pairing.notInSearch')}</p>}
      <p className="cx-first-pair-state" role="status">
        <i aria-hidden="true" />
        <span key={stage}>{state}</span>
      </p>
    </div>
  );
}

/**
 * The Miniserver has paired and its rooms are here: the pairing done and counted, and a moment later
 * the first run is over, at the door.
 */
function Arrived({ run, zones }: { run: Run; zones: ApiZoneState[] }) {
  const t = useT();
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
            <span className="cx-home-lbl mono">{crumb('loxone', 3, 3)}</span>
          </span>
          <h1 className="cx-home-greet">{t('firstRun.addInLoxone')}</h1>
        </div>
      </header>
      <div className="cx-first-body">
        <Pairing serial={run.setup?.serial || run.paired?.devices[0]?.serial || ''} slow={false} rooms={count} />
      </div>
    </div>
  );
}

function Asking({ run }: { run: Run }) {
  const t = useT();
  /*
   * A page opened again while the server waits for its Miniserver comes back to the wait; one opened
   * once it has paired, to the wait its rooms are about to leave.
   */
  const pairing = run.setup?.loxone === true || run.paired !== null;
  /* Signed in at Home Assistant, it goes on with the areas; turned away there, it asks which one again. */
  const joined = run.setup?.homeAssistant;
  const [turnedAway] = useState(() => homeAssistantReturn()?.code ?? null);
  useEffect(homeAssistantReturned, []);
  const [step, setStepNow] = useState<Step>(
    pairing ? 'loxone' : run.restored ? 'account' : joined ? (joined.rooms > 0 ? 'account' : 'areas') : turnedAway ? 'homeassistant' : 'welcome',
  );
  const [path, setPath] = useState<Path>(pairing ? 'loxone' : run.restored ? 'restored' : joined || turnedAway ? 'homeassistant' : 'rooms');
  const home = useHomeAssistant(step === 'areas' || step === 'joining');
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  /* Until something is switched, the areas that are rooms already. */
  const areas = chosen ?? new Set((home.status?.areas ?? []).filter((area) => area.zoneId !== null).map((area) => area.id));
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(turnedAway && !joined ? homeAssistantRefusal(turnedAway) : null);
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
  const leaveHome = async (): Promise<void> => {
    setBusy(true);
    const refused = await run.leaveHomeAssistant();
    setBusy(false);
    if (refused) {
      setSaid(refused);
      return;
    }
    setChosen(null);
    go('from');
  };
  const chooseAreas = async (): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const refused = await run.chooseAreas([...areas]);
    setBusy(false);
    if (refused) setSaid(refused);
    else go('joining');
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
          : step === 'areas'
            ? () => void leaveHome()
            : (step === 'account' && path === 'homeassistant') || step === 'joining'
              ? () => go('areas')
              : step === 'homeassistant' || (step === 'account' && path === 'rooms')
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
    label = t('firstRun.welcome.label', { host: window.location.hostname });
    title = t('firstRun.welcome.title');
    lead = t('firstRun.welcome.lead');
    body = (
      <>
        <Picks
          busy={busy}
          settled={settled}
          picks={[
            {
              id: 'setUp',
              name: t('firstRun.welcome.setUp'),
              say: t('firstRun.welcome.setUpSay'),
              next: t('firstRun.welcome.setUpNext'),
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
    foot = t.rich(busy ? 'firstRun.welcome.restoringFoot' : 'firstRun.welcome.restoreFoot', {
      restore: (
        <button type="button" className="cx-first-link" onClick={() => settled() && file.current?.click()} disabled={busy}>
          {t(busy ? 'firstRun.welcome.restoring' : 'firstRun.welcome.restore')}
        </button>
      ),
    });
  } else if (step === 'use') {
    label = t('firstRun.use.label');
    title = t('firstRun.use.title');
    lead = t('firstRun.use.lead');
    body = (
      <Picks
        busy={busy}
        settled={settled}
        picks={[
          {
            id: 'rooms',
            name: t('firstRun.use.multiroom'),
            say: t('firstRun.use.multiroomSay'),
            next: t('firstRun.use.multiroomNext'),
            pick: () => {
              setPath('rooms');
              go('from');
            },
          },
          {
            id: 'apps',
            name: t('firstRun.use.server'),
            say: t('firstRun.use.serverSay'),
            next: t('firstRun.use.nextAccount'),
            pick: () => {
              setPath('apps');
              go('account');
            },
          },
        ]}
      />
    );
    foot = t('firstRun.use.foot');
  } else if (step === 'from') {
    label = crumb('rooms', 2, 3);
    title = t('firstRun.from.title');
    lead = t('firstRun.from.lead');
    body = (
      <Picks
        busy={busy}
        settled={settled}
        picks={[
          {
            id: 'managed',
            name: t('firstRun.from.managed'),
            say: t('firstRun.from.managedSay'),
            next: t('firstRun.use.nextAccount'),
            pick: () => {
              setPath('rooms');
              go('account');
            },
          },
          {
            id: 'loxone',
            name: t('firstRun.from.loxone'),
            say: t('firstRun.from.loxoneSay'),
            next: t('firstRun.from.loxoneNext'),
            pick: () => {
              setPath('loxone');
              void loxone(true);
            },
          },
          {
            id: 'homeassistant',
            name: t('firstRun.from.homeAssistant'),
            say: t('firstRun.from.homeAssistantSay'),
            next: t('firstRun.from.homeAssistantNext'),
            pick: () => {
              setPath('homeassistant');
              go('homeassistant');
            },
          },
        ]}
      />
    );
  } else if (step === 'homeassistant') {
    label = crumb('homeassistant', 3, 5);
    title = t('firstRun.homeAssistant.title');
    lead = t('firstRun.homeAssistant.lead');
    body = <HomeAssistantFind />;
  } else if (step === 'areas') {
    label = crumb('homeassistant', 4, 5);
    title = t('firstRun.homeAssistant.areasTitle');
    lead = t('firstRun.homeAssistant.areasLead');
    body = (
      <div className="cx-first-next">
        <HomeAssistantAreas status={home.status} chosen={areas} onChosen={setChosen} busy={busy} />
        {(home.status?.areas.length ?? 0) > 0 && (
          <button type="button" className="cx-ha-go" onClick={() => settled() && void chooseAreas()} disabled={busy || areas.size === 0}>
            {areas.size === 0 ? t('firstRun.homeAssistant.areasNone') : t('firstRun.homeAssistant.areasGo', { count: areas.size })}
            {areas.size > 0 && <Arrow />}
          </button>
        )}
      </div>
    );
    const all = home.status?.areas ?? [];
    foot =
      areas.size < all.length && all.length > 1
        ? t.rich('firstRun.homeAssistant.areasFootAll', {
            all: (
              <button type="button" className="cx-first-link" onClick={() => setChosen(new Set(all.map((area) => area.id)))} disabled={busy}>
                {t('firstRun.homeAssistant.areasAll')}
              </button>
            ),
          })
        : t('firstRun.homeAssistant.areasFoot');
  } else if (step === 'joining') {
    label = crumb('homeassistant', 4, 5);
    title = t('firstRun.homeAssistant.joiningTitle');
    lead = t('firstRun.homeAssistant.joiningLead');
    body = <HomeAssistantJoining url={home.status?.url} settled={settled} onDone={() => go('account')} />;
  } else if (step === 'account') {
    label = path === 'restored' ? crumb('restored') : path === 'rooms' ? crumb('rooms', 3, 3) : path === 'homeassistant' ? crumb('homeassistant', 5, 5) : crumb('apps', 2, 2);
    title = t('firstRun.account.title');
    lead = t(path === 'homeassistant' ? 'firstRun.account.leadHome' : 'firstRun.account.lead');
    body = (
      <div className="cx-first-next">
        <Account onSend={run.makeAccount} />
      </div>
    );
    foot =
      path === 'restored' ? (
        <>
          {run.restored && run.restored.length > 0 ? t('firstRun.account.sealed', { count: run.restored.length, names: names(run.restored) }) : t('firstRun.account.noAccount')}{' '}
          {t('firstRun.account.nameRuleRestored')}
        </>
      ) : (
        <>
          {t('firstRun.account.nameRule')} {t(path === 'rooms' ? 'firstRun.account.thenRooms' : path === 'homeassistant' ? 'firstRun.account.thenSpeakers' : 'firstRun.account.thenApps')}
        </>
      );
  } else {
    label = crumb('loxone', 3, 3);
    title = t('firstRun.addInLoxone');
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
                {t('firstRun.back')}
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
