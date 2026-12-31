/**
 * Home Assistant integrated: which one, and which of its areas are rooms.
 *
 * The same two questions wherever they are asked, in a new server's first run (`FirstRun`) and in
 * configure (`Configure`). The first ends at Home Assistant's own sign-in, in this same page, so no
 * token is copied by hand; what the browser comes back with is `homeAssistantReturn`'s.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, type HomeAssistantPlayers, type HomeAssistantStatus } from '@/api/client';
import { Arrow, Picks } from '@/art/setup/Picks';
import { t, useT } from '@/i18n';
import { signInAtHomeAssistant } from '@/state/homeAssistantReturn';
import { useApi } from '@/state/ServerContext';

const POLL_MS = 3000;
/** How long it stands there that the rooms are in, before the first run goes on. */
const JOINED_MS = 1800;

/** Why something with Home Assistant did not go through, in a sentence. */
export function homeAssistantRefusal(code: string | undefined): string {
  switch (code) {
    case 'home-assistant-unreachable':
      return t('homeAssistant.refused.unreachable');
    case 'invalid-home-assistant-url':
      return t('homeAssistant.refused.address');
    case 'home-assistant-too-old':
      return t('homeAssistant.refused.tooOld');
    case 'home-assistant-not-reached':
      return t('homeAssistant.refused.notReached');
    case 'zone-limit-reached':
      return t('homeAssistant.refused.tooMany');
    case 'not-connected':
      return t('homeAssistant.refused.notConnected');
    default:
      return t('homeAssistant.refused.failed');
  }
}

export function refusalOf(err: unknown): string {
  return homeAssistantRefusal(err instanceof ApiError ? err.code : undefined);
}

/** How it stands, asked again every few seconds: one on the network and an area made there come in by themselves. */
export function useHomeAssistant(on = true): { status: HomeAssistantStatus | null; failed: boolean; reload: () => void } {
  const api = useApi();
  const [status, setStatus] = useState<HomeAssistantStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback((): void => {
    void api
      .homeAssistant()
      .then((next) => {
        setStatus(next);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [api]);
  useEffect(() => {
    if (!on) return undefined;
    reload();
    const poll = window.setInterval(reload, POLL_MS);
    return () => window.clearInterval(poll);
  }, [on, reload]);
  return { status, failed, reload };
}

/** The integration's own page in the Marketplace there, where its owner agrees to what it asks. */
export function openMarketplace(url: string | null | undefined): void {
  window.open(`${url ?? ''}/_my_redirect/hacs_repository?owner=sonn-audio&repository=sonn-ha&category=integration`, '_blank', 'noopener');
}

/** How the integration is installed by hand. */
export function openByHand(): void {
  window.open('https://github.com/sonn-audio/sonn-ha#install', '_blank', 'noopener');
}

type PlayersStep = 'install' | 'restart' | 'add';

/**
 * The rooms as media players there, and the step that brings them closer. Asked again only while
 * something is under way there, as the answer costs Home Assistant some work.
 */
export function useHomeAssistantPlayers(on: boolean): {
  players: HomeAssistantPlayers | null;
  failed: boolean;
  taking: boolean;
  said: string | null;
  take: (step: PlayersStep) => Promise<HomeAssistantPlayers | null>;
} {
  const api = useApi();
  const [players, setPlayers] = useState<HomeAssistantPlayers | null>(null);
  const [failed, setFailed] = useState(false);
  const [taking, setTaking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const moving = on && !taking && (players === null || players.working || players.step === null || players.step === 'restarting');
  useEffect(() => {
    if (!moving) return undefined;
    let current = true;
    const read = (): void =>
      void api
        .homeAssistantPlayers()
        .then((next) => current && (setPlayers(next), setFailed(false)))
        .catch(() => current && setFailed(true));
    read();
    const poll = window.setInterval(read, POLL_MS);
    return () => {
      current = false;
      window.clearInterval(poll);
    };
  }, [api, moving]);
  /* Back from Home Assistant, where something may have been done. */
  useEffect(() => {
    if (!on || taking) return undefined;
    const back = (): void => void api.homeAssistantPlayers().then(setPlayers).catch(() => undefined);
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [api, on, taking]);
  const take = async (step: PlayersStep): Promise<HomeAssistantPlayers | null> => {
    setTaking(true);
    setSaid(null);
    try {
      const next = await api.takePlayersStep(step);
      setPlayers(next);
      return next;
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      setSaid(code === 'home-assistant-refused' ? t(`homeAssistant.players.failed.${step}`) : homeAssistantRefusal(code));
      return null;
    } finally {
      setTaking(false);
    }
  };
  return { players, failed, taking, said, take };
}

/** Which Home Assistant: those on the network, and the address of one that is not found. `rooms`: for its areas to be the rooms. */
export function HomeAssistantFind({ rooms = true }: { rooms?: boolean }) {
  const api = useApi();
  const t = useT();
  const { status, failed } = useHomeAssistant();
  const [address, setAddress] = useState('');
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const signIn = async (url: string): Promise<void> => {
    setBusy(true);
    setSaid(null);
    try {
      await signInAtHomeAssistant(api, url, rooms);
    } catch (err) {
      setSaid(refusalOf(err));
      setBusy(false);
    }
  };
  const send = (event: FormEvent): void => {
    event.preventDefault();
    if (address.trim() && !busy) void signIn(address.trim());
  };
  const found = status?.found ?? [];
  /* The address is the second way: it stands open only when there is no first. */
  const asked = status !== null || failed;
  const typed = typing || (asked && found.length === 0);
  return (
    <div className="cx-first-next cx-ha">
      {found.length > 0 && (
        <Picks
          busy={busy}
          settled={() => true}
          picks={found.map((one) => ({
            id: one.url,
            name: one.name,
            say: one.url.replace(/^https?:\/\//, ''),
            next: t('homeAssistant.next'),
            pick: () => void signIn(one.url),
          }))}
        />
      )}
      {typed ? (
        <form className="cx-first-form cx-ha-form" onSubmit={send} data-busy={busy || undefined}>
          <input
            className="cx-first-input"
            name="address"
            aria-label={t('homeAssistant.address')}
            placeholder={t('homeAssistant.addressPlaceholder')}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
            autoFocus={typing}
            value={address}
            disabled={busy}
            onChange={(event) => setAddress(event.target.value)}
          />
          <button className="cx-first-go" type="submit" disabled={busy || address.trim() === ''} aria-label={t('homeAssistant.signIn')}>
            <Arrow size={16} />
          </button>
        </form>
      ) : null}
      {said && (
        <p className="cx-first-said" role="alert">
          {said}
        </p>
      )}
      {asked && found.length === 0 ? (
        <p className="cx-first-foot">{t('homeAssistant.searchingFoot')}</p>
      ) : (
        !typed &&
        asked && (
          <p className="cx-first-foot">
            {t.rich('homeAssistant.findFoot', {
              type: (
                <button type="button" className="cx-first-link" onClick={() => setTyping(true)} disabled={busy}>
                  {t('homeAssistant.typeIt')}
                </button>
              ),
            })}
          </p>
        )
      )}
    </div>
  );
}

/**
 * Which areas are rooms: each an answer that is pressed, lit once it is one. More than one may be, so
 * none leads on by itself. What is chosen is kept by whoever asks.
 */
export function HomeAssistantAreas({ status, chosen, onChosen, busy }: { status: HomeAssistantStatus | null; chosen: ReadonlySet<string>; onChosen: (next: Set<string>) => void; busy: boolean }) {
  const t = useT();
  if (!status) return null;
  if (status.areas.length === 0) {
    return <p className="cx-first-foot">{t(status.connected ? 'homeAssistant.noAreas' : 'homeAssistant.refused.notConnected')}</p>;
  }
  const turn = (id: string): void => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    onChosen(next);
  };
  return (
    <ul className="cx-ha-areas" aria-label={t('homeAssistant.areas')}>
      {status.areas.map((area) => (
        <li key={area.id}>
          <button type="button" className="cx-ha-area" aria-pressed={chosen.has(area.id)} onClick={() => turn(area.id)} disabled={busy}>
            <span>{area.name}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={chosen.has(area.id) ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 6v12M6 12h12'} />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * The rooms becoming players there, in the first run. The server does it by itself and this says so,
 * then leads on; it only asks where Home Assistant needs its owner: a restart, what the Marketplace
 * wants agreed to, or an install by hand. Any of it can wait for the Server page.
 */
export function HomeAssistantJoining({ url, onDone, settled }: { url: string | null | undefined; onDone: () => void; settled: () => boolean }) {
  const t = useT();
  const { players, failed, taking, said, take } = useHomeAssistantPlayers(true);
  const step = players?.step ?? null;
  const working = taking || players === null || players.working || step === null || step === 'restarting';
  /* Sent there for it, and back with that done: then the rest goes on by itself again. */
  const sent = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (step !== 'added') return undefined;
    const timer = window.setTimeout(() => done.current(), JOINED_MS);
    return () => window.clearTimeout(timer);
  }, [step]);
  useEffect(() => {
    if (!sent.current || working || (step !== 'install' && step !== 'add')) return;
    sent.current = false;
    void take(step);
  }, [step, working, take]);

  const goOn = (
    <button type="button" className="cx-first-link" onClick={() => settled() && onDone()}>
      {t('homeAssistant.joining.goOn')}
    </button>
  );
  if (step === 'added' || working) {
    return (
      <div className="cx-first-next cx-ha">
        <p className="cx-first-pair-state" role="status" data-done={step === 'added' || undefined}>
          <i aria-hidden="true" />
          <span key={step}>{t(step === 'added' ? 'homeAssistant.joining.added' : failed ? 'homeAssistant.refused.notConnected' : 'homeAssistant.joining.working')}</span>
        </p>
        {step !== 'added' && <p className="cx-first-foot">{t.rich('homeAssistant.joining.meanwhile', { goOn })}</p>}
      </div>
    );
  }
  const asked = step as Exclude<typeof step, null | 'added' | 'restarting'>;
  const act = (): void => {
    if (asked === 'prepare' || asked === 'by-hand') {
      sent.current = true;
      if (asked === 'prepare') openMarketplace(url);
      else openByHand();
    } else {
      // It is away for a while then, and the rooms are added once it is back: no need to wait for it.
      void take(asked).then((next) => next?.step === 'restarting' && onDone());
    }
  };
  return (
    <div className="cx-first-next cx-ha">
      <Picks
        busy={false}
        settled={settled}
        picks={[
          { id: asked, name: t(`homeAssistant.players.act.${asked}`), say: t(`homeAssistant.joining.say.${asked}`), next: t(`homeAssistant.joining.next.${asked}`), pick: act },
          { id: 'later', name: t('homeAssistant.joining.later'), say: t('homeAssistant.joining.laterSay'), next: t('homeAssistant.joining.laterNext'), pick: onDone },
        ]}
      />
      {said && (
        <p className="cx-first-said" role="alert">
          {said}
        </p>
      )}
    </div>
  );
}
