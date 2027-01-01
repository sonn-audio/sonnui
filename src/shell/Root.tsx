/**
 * The shell around the player: the splash, and what is drawn over the app.
 *
 * Two things that are easy to get wrong separately:
 *
 *  - **The splash is the connecting phase**, not a timer. It leaves when the event stream has
 *    answered *and* it has been on screen long enough not to flash — whichever is later. A local
 *    server answers in 40 ms, and a mark that appears and vanishes inside one frame reads as a
 *    glitch rather than as a boot. How it leaves is its own business: the mark flies to its
 *    place in the frame and the frame draws itself (`Intro`).
 *  - **The frame is drawn over the app**, not inside it: the wordmark and the way out to admin sit
 *    outside the player so nothing the player does can move them.
 *  - **The player opens to someone.** A server with accounts asks who this is first, and the splash
 *    is where it asks (`Intro`'s `asking`). The app is not rendered behind the question, so nothing
 *    of the house shows before the answer; it comes up once the answer is yes, and the splash leaves
 *    over it as it always does. A server without accounts, or one too old to have a door, is not asked.
 *  - **A new server is set up in the player**, not at the door. It has no accounts, so it opens, and
 *    Home welcomes and asks (`FirstRun`). The answers go to the server's admin API from here, and the
 *    first run ends with the first account signed in, whose name comes into the ring that stood
 *    empty at the end of the top line; or, once a Miniserver has paired and its rooms are here, at
 *    the door, where its users sign in. A backup put back instead ends it at the door too, or goes
 *    on with it when the backup's accounts could not come along.
 *
 * There used to be two players here — a technical face and an art one — with a switch, a remembered
 * choice, a hash route and a cover that flew between them. One of them has absorbed the other: the
 * instruments are a *view* of the player now (`art/Signal`) rather than a second application, so the
 * machinery that kept two shells in step is gone. What it protected is not: the sleeve still flies,
 * between the stage and the deck, through the same `coverMorph`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import type { ApiPaired, ApiSession, ApiSetup } from '@/api/types';
import { ArtApp } from '@/art/ArtApp';
import { UpdatesProvider } from '@/art/Updates';
import { t } from '@/i18n';
import { Intro, WELCOME_READ_MS } from '@/shell/Intro';
import { HomeScreen } from '@/shell/HomeScreen';
import { homeScreenDue } from '@/shell/browserBars';
import { phoneIsNext } from '@/art/OnPhone';
import { UpdateWords, Updating, UpdatingContext, cameBack, type Update } from '@/shell/Updating';
import { useApi, useServer } from '@/state/ServerContext';
import { refusalOf } from '@/art/setup/HomeAssistant';
import { backFromHomeAssistant, finishHomeAssistantReturn } from '@/state/homeAssistantReturn';
import { FirstRunContext, type FirstRun } from '@/state/FirstRunContext';
import { SessionContext, type Session } from '@/state/SessionContext';

/** How long the splash stays even when the server answers instantly. */
const INTRO_MIN_MS = 1600;

/**
 * How long it stays when the server does not answer at all.
 *
 * `EventStream` retries forever and reports `connecting` between attempts — it never reports a
 * final failure, which is right for a house appliance and fatal for a splash that waits for one.
 * Without this cap an unreachable server means a mark breathing on black indefinitely, which is the
 * exact "is it broken or is it working" ambiguity the splash exists to remove. The shell behind it
 * says *reconnecting* in the rail, which is a far better answer than a splash can give.
 */
const INTRO_MAX_MS = 4200;

/**
 * How long a sign-in holds the splash before it leaves: the form goes, the mark settles and the name
 * comes up under it (`Intro`'s `who`), and is read before it goes home.
 */
const GREETING_MS = 1500;

/**
 * Back from the sign-in at Home Assistant: how long the splash says at least that it connects, and
 * then what came of it. Most servers answer at once, and a word that is gone at once was not read.
 */
const LINKING_MS = 1700;
const LINKED_MS = 1500;

/** How long to wait before asking again a server that did not answer who this is. */
const DOOR_RETRY_MS = 2000;

/** How often a new server waiting for its Miniserver is asked whether it has paired. */
const PAIRING_POLL_MS = 2500;

/** A server cleared and restarting: how often, and how many times, it is asked whether it is back. */
const RESTART_POLL_MS = 1000;
const RESTART_POLLS = 40;

/** The sentence for a refused sign-in, in the quiet voice of the rest of the splash. */
function refusal(err: unknown): string {
  const code = err instanceof ApiError ? err.code : '';
  if (code === 'invalid-credentials' || code === 'insufficient-permissions') {
    return t('root.refused.credentials');
  }
  if (code === 'miniserver-unreachable') {
    return t('root.refused.miniserverUnreachable');
  }
  if (code === 'miniserver-not-configured') {
    return t('root.refused.miniserverNotConfigured');
  }
  if (code === 'network-error') {
    return t('root.refused.network');
  }
  if (code === 'invalid-username') {
    return t('root.refused.username');
  }
  if (code === 'invalid-password') {
    return t('root.refused.password');
  }
  if (code === 'already-set-up' || code === 'auth-required') {
    return t('root.refused.alreadySetUp');
  }
  if (code === 'invalid-config' || code === 'invalid-json') {
    return t('root.refused.config');
  }
  return t('root.refused.failed');
}

/** A phone in a browser is shown the way out of it first (`HomeScreen`); then the player starts. */
export function Root() {
  const [asks, setAsks] = useState(homeScreenDue);
  return asks ? <HomeScreen onDone={() => setAsks(false)} /> : <Opened />;
}

function Opened() {
  const { status } = useServer();
  const api = useApi();

  /*
   * Whether the player may open. `checking` until the server has said; `asking` shows the sign-in in
   * the splash; `open` renders the app. `asked` stays once set, so the splash keeps its sign-in shape
   * while it leaves instead of dropping the mark back to the middle mid-flight.
   */
  const [door, setDoor] = useState<'checking' | 'asking' | 'open'>('checking');
  const [asked, setAsked] = useState(false);
  /* Integrated with Loxone: the door asks for a Loxone user account. */
  const [loxoneDoor, setLoxoneDoor] = useState(false);
  /* Who opened it, as the server named them; nobody on a server without accounts. */
  const [who, setWho] = useState<{ username: string; admin: boolean } | null>(null);
  const named = (session: ApiSession): void => {
    setWho(session.signedIn && session.username ? { username: session.username, admin: session.admin === true } : null);
  };
  /* A new server's first run, while it lasts. See `FirstRun`. */
  const [firstRun, setFirstRun] = useState<{ setup: ApiSetup | null; paired: ApiPaired | null; restored: string[] | null } | null>(null);

  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      // Back from the sign-in at Home Assistant, the server has it before it is asked how it stands.
      finishHomeAssistantReturn(api)
        .then(() => api.getSession())
        .then((session) => {
          if (!live) return;
          // A new server opens even when it asks for a sign-in: with Loxone started before a pairing,
          // its first run is still Home's. Paired, it is set up, and its users sign in at the door.
          const open = !session.required || session.signedIn || Boolean(session.setup);
          named(session);
          setLoxoneDoor(session.loxone === true);
          if (session.setup) setFirstRun({ setup: session.setup, paired: null, restored: null });
          setDoor(open ? 'open' : 'asking');
          if (!open) setAsked(true);
        })
        .catch((err: unknown) => {
          if (!live) return;
          // A server from before the door has no such route, and asks nobody.
          if (err instanceof ApiError && err.status === 404) {
            setDoor('open');
            return;
          }
          // Not answering: the splash says it is connecting, and asks again.
          retry = setTimeout(ask, DOOR_RETRY_MS);
        });
    };
    ask();
    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [api]);

  const settingUp = firstRun !== null;
  useEffect(() => {
    if (settingUp) phoneIsNext();
  }, [settingUp]);

  /*
   * Waiting for the Miniserver: asked until it has paired and brought its rooms. Paired, the session
   * says where they came in; somebody signed in meanwhile, here or elsewhere, ends the first run.
   */
  const waiting =
    firstRun?.setup?.loxone === true || (firstRun?.paired != null && firstRun.paired.devices.every((device) => device.rooms.length === 0));
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => {
      api
        .getSession()
        .then((session) => {
          if (session.setup) {
            const { loxone, serial } = session.setup;
            setFirstRun((now) =>
              now?.setup?.loxone === loxone && now.setup.serial === serial
                ? now
                : { setup: { loxone, serial }, paired: null, restored: now?.restored ?? null },
            );
          } else if (session.paired) {
            const { paired } = session;
            setFirstRun((now) =>
              JSON.stringify(now?.paired) === JSON.stringify(paired) ? now : { setup: null, paired, restored: null },
            );
          } else if (session.signedIn) {
            named(session);
            setFirstRun(null);
          } else {
            // Set up, and not by a sign-in here: the player starts again, at the door, as after
            // signing out. The door only asks from the start; changed under an open page it showed
            // nothing at all.
            window.location.reload();
          }
        })
        .catch(() => undefined);
    }, PAIRING_POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, api]);

  const firstRunValue = useMemo<FirstRun | null>(() => {
    if (!firstRun) return null;
    return {
      ...firstRun,
      connectLoxone: async (enabled) => {
        try {
          await api.setLoxone(enabled);
          const session = await api.getSession();
          if (!session.setup) return refusal(new ApiError(409, 'already-set-up'));
          setFirstRun({ setup: session.setup, paired: null, restored: firstRun.restored });
          return null;
        } catch (err) {
          return refusal(err);
        }
      },
      chooseAreas: async (areas) => {
        try {
          await api.chooseAreas(areas);
          return null;
        } catch (err) {
          return refusalOf(err);
        }
      },
      leaveHomeAssistant: async () => {
        try {
          await api.leaveHomeAssistant();
          const session = await api.getSession();
          if (!session.setup) return refusal(new ApiError(409, 'already-set-up'));
          setFirstRun({ setup: session.setup, paired: null, restored: firstRun.restored });
          return null;
        } catch (err) {
          return refusal(err);
        }
      },
      restore: async (file) => {
        let backup: unknown;
        try {
          backup = JSON.parse(await file.text());
        } catch {
          return refusal(new ApiError(400, 'invalid-config'));
        }
        // An export is the configuration itself: the server's own part is what it cannot be without.
        const system = (backup as { system?: { audioserver?: unknown } } | null)?.system;
        if (!backup || typeof backup !== 'object' || Array.isArray(backup) || !system || typeof system.audioserver !== 'object') {
          return refusal(new ApiError(400, 'invalid-config'));
        }
        try {
          const { dropped } = await api.importConfig(backup as Record<string, unknown>);
          const session = await api.getSession();
          if (session.setup) {
            setFirstRun({ setup: session.setup, paired: null, restored: dropped });
            return null;
          }
          // Set up by what it brought: the player starts again, at the door, as after signing out.
          window.location.reload();
          return null;
        } catch (err) {
          return refusal(err);
        }
      },
      makeAccount: async (username, password) => {
        try {
          await api.makeFirstAccount(username, password);
          // Signed in, the first run ends, under the name now in the ring.
          named(await api.signIn(username, password));
          setFirstRun(null);
          return null;
        } catch (err) {
          return refusal(err);
        }
      },
      // As after signing out: the door only asks from the start.
      toDoor: () => window.location.reload(),
    };
  }, [firstRun, api]);

  /* Just signed in: the splash holds a moment for the name. See `GREETING_MS`. */
  const [greeting, setGreeting] = useState(false);
  useEffect(() => {
    if (!greeting) return undefined;
    const timer = setTimeout(() => setGreeting(false), GREETING_MS);
    return () => clearTimeout(timer);
  }, [greeting]);

  const signIn = useCallback(
    async (username: string, password: string): Promise<string | null> => {
      try {
        named(await api.signIn(username, password));
        setGreeting(true);
        setDoor('open');
        return null;
      } catch (err) {
        return refusal(err);
      }
    },
    [api],
  );

  /*
   * An admin's rights run out some hours after the password, and the session does not. What then needs
   * them waits here for the password (`RightsPanel`) and goes on. Left without it, nothing asks again
   * until something is pressed: a panel that keeps reading by itself would bring the question back.
   */
  const [rights, setRights] = useState(0);
  const [asking, setAsking] = useState(false);
  const waitingForRights = useRef<((given: boolean) => void)[]>([]);
  const left = useRef(false);
  const answer = useCallback((given: boolean): void => {
    left.current = !given;
    if (given) setRights((times) => times + 1);
    setAsking(false);
    waitingForRights.current.splice(0).forEach((go) => go(given));
  }, []);
  const manages = who?.admin === true;
  useEffect(() => {
    if (!manages) return undefined;
    api.askRights = () => {
      if (left.current) return Promise.resolve(false);
      setAsking(true);
      return new Promise((resolve) => waitingForRights.current.push(resolve));
    };
    const pressed = (): void => {
      left.current = false;
    };
    window.addEventListener('pointerdown', pressed, true);
    window.addEventListener('keydown', pressed, true);
    return () => {
      api.askRights = null;
      window.removeEventListener('pointerdown', pressed, true);
      window.removeEventListener('keydown', pressed, true);
    };
  }, [api, manages]);

  /*
   * Leaving starts the player again, at the door: the intro comes back and asks. Again rather than
   * closing the app behind a form, so nothing of the house is left standing after it. Whatever the
   * server said, the reload asks it anew and shows the truth: the door if the session ended, the
   * house if it did not.
   */
  const session = useMemo<Session | null>(
    () =>
      who && {
        ...who,
        rights,
        asking: asking
          ? {
              give: async (password) => {
                try {
                  await api.signIn(who.username, password);
                } catch (err) {
                  return err instanceof ApiError && err.code === 'invalid-credentials' ? t('root.refused.notYourPassword') : refusal(err);
                }
                answer(true);
                return null;
              },
              leave: () => answer(false),
            }
          : null,
        signOut: () => {
          void api
            .signOut()
            .catch(() => undefined)
            .finally(() => window.location.reload());
        },
        /*
         * Clearing is the admin UI's: emptied, started again, and waited for. The password first, as a
         * sign-in: it is the yes, and it opens the admin's rights again when they had run out. Back, the
         * player starts again, and a new server's first run is Home.
         */
        ...(who.admin
          ? {
              clearServer: async (password: string): Promise<string | null> => {
                try {
                  await api.signIn(who.username, password);
                  await api.clearConfig();
                } catch (err) {
                  // Only the password was asked for, so a no is about the password.
                  return err instanceof ApiError && err.code === 'invalid-credentials' ? t('root.refused.notYourPassword') : refusal(err);
                }
                // The wipe has landed; a restart that does not answer still comes up clean.
                await api.restartServer().catch(() => undefined);
                for (let attempt = 0; attempt < RESTART_POLLS; attempt += 1) {
                  await new Promise((resolve) => window.setTimeout(resolve, RESTART_POLL_MS));
                  if (await api.getSession().then(() => true, () => false)) break;
                }
                window.location.reload();
                return null;
              },
            }
          : {}),
      },
    [who, api, rights, asking, answer],
  );

  /*
   * An old bookmark does not get to leave a lie in the address bar.
   *
   * `#/technical` and `#/art` addressed the two faces. There is one player now, so the hash routes
   * nothing — and a url that names a face the app no longer has is the kind of small untruth that
   * later reads as a bug. Cleared once, on arrival, without adding a history entry.
   */
  useEffect(() => {
    if (/^#\/?(technical|art)$/i.test(window.location.hash)) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const [intro, setIntro] = useState<'holding' | 'leaving' | 'gone'>('holding');
  const [minElapsed, setMinElapsed] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  /* A new server, nobody in it yet: the splash welcomes it to Sonn and gives the welcome time. */
  // Integrated with Home Assistant already, or just back from there, it is in the middle of its first run.
  const fresh = firstRun?.setup != null && !firstRun.setup.homeAssistant && !who && !backFromHomeAssistant;
  const [link, setLink] = useState<'connecting' | 'connected' | 'notConnected'>('connecting');
  const [linkRead, setLinkRead] = useState(!backFromHomeAssistant);
  useEffect(() => {
    if (!backFromHomeAssistant) return undefined;
    let live = true;
    const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    void (async () => {
      const [came] = await Promise.all([finishHomeAssistantReturn(api), wait(LINKING_MS)]);
      if (!live) return;
      setLink(came?.code ? 'notConnected' : 'connected');
      await wait(LINKED_MS);
      if (live) setLinkRead(true);
    })();
    return () => {
      live = false;
    };
  }, [api]);
  const [welcomed, setWelcomed] = useState(false);
  useEffect(() => {
    if (!fresh) return undefined;
    const read = setTimeout(() => setWelcomed(true), WELCOME_READ_MS);
    return () => clearTimeout(read);
  }, [fresh]);

  useEffect(() => {
    const min = setTimeout(() => setMinElapsed(true), INTRO_MIN_MS);
    const max = setTimeout(() => setGaveUp(true), INTRO_MAX_MS);
    return () => {
      clearTimeout(min);
      clearTimeout(max);
    };
  }, []);

  /*
   * Resolved means "we know how this went, or we have waited long enough to stop pretending".
   * The stream is up, or the cap expired — see `INTRO_MAX_MS`.
   */
  const resolved = door === 'open' && !greeting && linkRead && (!fresh || welcomed) && ((status === 'open' && minElapsed) || gaveUp);

  useEffect(() => {
    if (resolved) {
      setIntro((now) => (now === 'holding' ? 'leaving' : now));
    }
  }, [resolved]);

  /*
   * Once the splash is gone, the top line's mark carries `view-transition-name: sonn-mark` (see
   * `app.css`), so a navigation to the console can fly it across. Published on the document rather than
   * threaded through the player: the splash and the top line must never hold the name at the same time,
   * and this is the one place that knows when the splash has left.
   */
  useEffect(() => {
    if (intro === 'gone') {
      document.documentElement.dataset.arrived = '';
    }
  }, [intro]);

  const arrived = useCallback(() => setIntro('gone'), []);

  /* An update was installed and starts the player again: see `Updating`. */
  const [updating, setUpdating] = useState<Update | null>(null);

  return (
    <>
      {/* One player, so no key and no entrance to replay: the splash's own arrival is the entrance. */}
      <div className="face">
        {door === 'open' && (
          <SessionContext.Provider value={session}>
            <FirstRunContext.Provider value={firstRunValue}>
              <UpdatingContext.Provider value={setUpdating}>
                <UpdatesProvider>
                  <ArtApp arrived={intro === 'gone'} />
                </UpdatesProvider>
              </UpdatingContext.Provider>
            </FirstRunContext.Provider>
          </SessionContext.Provider>
        )}
      </div>

      {intro !== 'gone' && (
        <Intro
          leaving={intro === 'leaving'}
          onGone={arrived}
          vt
          asking={asked}
          onSignIn={signIn}
          who={who?.username ?? null}
          fresh={fresh}
          loxone={loxoneDoor}
          standing={cameBack !== null}
          named={backFromHomeAssistant}
          words={
            backFromHomeAssistant ? (
              <div className="intro-you-row" data-part="welcome" role="status" key={link}>
                <span className="intro-you-hello">{t(`intro.homeAssistant.${link}`)}</span>
                <span className="intro-you">Home Assistant</span>
              </div>
            ) : (
              cameBack && <UpdateWords update={cameBack} how={cameBack.how} />
            )
          }
        />
      )}
      {updating && <Updating update={updating} />}
    </>
  );
}
