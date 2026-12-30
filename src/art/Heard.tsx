/**
 * What the house listened to: one line on Home (`useHeardLine`), and this page behind it.
 *
 * The page says it in the order it is asked: how long, how much of a day, who and what, in which room,
 * from where. Its lists are the rows records stand in everywhere else, with the time at the end. The
 * rooms and the sources have no sleeve: they stand on the line a room has on Home, lit as far as
 * their share of the longest.
 *
 * About the house and not about who listened. The server keeps it, and an admin switches it off or
 * clears it on the server's page.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ApiListening, ApiListeningPeriod } from '@/api/types';
import { itemCoverCss } from '@/art/cover';
import { locale, useT } from '@/i18n';
import { bareAlbum } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

const PERIODS: ApiListeningPeriod[] = ['week', 'month', 'year'];

/** Less than this says nothing yet about a house. */
const WORTH_SAYING = 3600;

/** While it is shown it goes on being true: what plays now counts along. */
const AGAIN_MS = 60_000;

const ROWS = 8;

type T = ReturnType<typeof useT>;

/** `11 hours`, or under an hour `40 minutes`: for in a sentence. */
function hours(t: T, seconds: number): string {
  return seconds < 3600 ? t('heard.minutes', { count: Math.round(seconds / 60) }) : t('heard.hours', { count: Math.round(seconds / 3600) });
}

/** `3 h 20 m`: for at the end of a row. */
function span(t: T, seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && t('heard.h', { h }), m > 0 && t('heard.m', { m })].filter(Boolean).join(' ');
}

/** The one line Home has of it, and the period it speaks of; null while there is nothing worth it. */
export function useHeardLine(): { text: string; period: ApiListeningPeriod } | null {
  const api = useApi();
  const t = useT();
  const [heard, setHeard] = useState<ApiListening | null>(null);
  useEffect(() => {
    let live = true;
    const read = async (): Promise<void> => {
      const week = await api.listening('week');
      /* A Monday has no week yet: the month then. */
      const said = week && week.enabled && week.seconds < WORTH_SAYING ? await api.listening('month') : week;
      if (live) setHeard(said);
    };
    const go = (): void => void read().catch(() => undefined);
    go();
    const every = window.setInterval(go, AGAIN_MS * 5);
    return () => {
      live = false;
      window.clearInterval(every);
    };
  }, [api]);
  if (!heard?.enabled || heard.seconds < WORTH_SAYING) return null;
  const [most] = heard.rooms;
  const all = heard.rooms.reduce((sum, room) => sum + room.seconds, 0);
  const text = t(`heard.line.${heard.period}`, { hours: hours(t, heard.seconds) });
  return {
    text: most && heard.rooms.length > 1 && most.seconds * 2 > all ? t('heard.line.mostly', { line: text, room: most.name }) : text,
    period: heard.period,
  };
}

export function Heard({ opened, onBack }: { opened: ApiListeningPeriod; onBack: () => void }) {
  const api = useApi();
  const t = useT();
  const [period, setPeriod] = useState(opened);
  const [heard, setHeard] = useState<ApiListening | null>(null);

  useEffect(() => {
    let live = true;
    const read = (): void => {
      api.listening(period).then((next) => live && setHeard(next), () => undefined);
    };
    read();
    const every = window.setInterval(read, AGAIN_MS);
    return () => {
      live = false;
      window.clearInterval(every);
    };
  }, [api, period]);

  /* The lit stretch under the open word, as Home's lists have it. */
  const words = useRef<HTMLSpanElement>(null);
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const on = words.current?.querySelector<HTMLElement>('[data-on]');
    setLit(on ? { x: on.offsetLeft, w: on.offsetWidth } : null);
  }, [period, t]);

  const quiet = heard !== null && heard.seconds < 60;
  return (
    <div className="cx-home cx-heard">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <button type="button" className="cx-home-lbl mono" data-act onClick={onBack}>
            {t('heard.back')}
          </button>
          <h1 className="cx-home-greet">
            {!heard ? '\u00a0' : quiet ? t(`heard.quiet.${heard.period}`) : t(`heard.title.${heard.period}`, { hours: hours(t, heard.seconds) })}
          </h1>
        </div>
        <span className="cx-home-lately-words" ref={words}>
          {PERIODS.map((which) => (
            <button
              type="button"
              key={which}
              className="cx-home-lbl mono cx-home-lately-word"
              data-on={period === which || undefined}
              aria-pressed={period === which}
              onClick={() => setPeriod(which)}
            >
              {t(`heard.word.${which}`)}
            </button>
          ))}
          {lit && <i className="cx-home-lately-lit" aria-hidden="true" style={{ '--x': `${lit.x}px`, '--w': `${lit.w}px` } as CSSProperties} />}
        </span>
      </header>
      {heard && !quiet && (
        <>
          <p className="cx-cfg-lead">{perDay(t, heard)}</p>
          <div className="cx-heard-lists">
            <List name={t('heard.artists')} none={t('heard.none')}>
              {heard.artists.slice(0, ROWS).map((artist) => (
                <Sleeved key={artist.name} cover={artist.coverUrl} title={artist.name} time={span(t, artist.seconds)} />
              ))}
            </List>
            <List name={t('heard.albums')} none={t('heard.none')}>
              {heard.albums.slice(0, ROWS).map((album) => (
                <Sleeved key={`${album.title}\n${album.artist}\n${album.coverUrl}`} cover={album.coverUrl} title={bareAlbum(album.title)} sub={album.artist} time={span(t, album.seconds)} />
              ))}
            </List>
            <List name={t('heard.rooms')}>
              <Shares of={heard.rooms.map((room) => ({ key: String(room.zoneId), name: room.name, seconds: room.seconds }))} />
            </List>
            <List name={t('heard.from')}>
              <Shares of={sourcesOf(t, heard.sources)} />
            </List>
          </div>
        </>
      )}
    </div>
  );
}

/** `2 h 40 m a day`, and since when, where the keeping of it began within the period. */
function perDay(t: T, heard: ApiListening): string {
  const day = t('heard.perDay', { time: span(t, heard.secondsPerDay) });
  if (heard.since === null) return day;
  const since = new Date(heard.since);
  const today = new Date();
  const kept = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(since.getFullYear(), since.getMonth(), since.getDate()).getTime()) / 86_400_000) + 1;
  /* Kept from before the period, or from its first day: then the period says it. */
  const first = heard.period === 'week' ? since.getDay() === 1 : since.getDate() === 1 && (heard.period === 'month' || since.getMonth() === 0);
  if (kept !== heard.days || first) return day;
  return t('heard.since', { day, date: since.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) });
}

/** One row for each way music comes in: the stations together are the radio, a service is itself. */
function sourcesOf(t: T, sources: ApiListening['sources']): Share[] {
  const found = new Map<string, Share>();
  for (const { kind, name, seconds } of sources) {
    const own = kind === 'linein' || kind === 'streaming' ? name : '';
    const said = own || t(`heard.kind.${kind}`);
    const held = found.get(said);
    if (held) held.seconds += seconds;
    else found.set(said, { key: said, name: said, seconds });
  }
  return [...found.values()].sort((a, b) => b.seconds - a.seconds);
}

function List({ name, none, children }: { name: string; none?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="cx-home-lbl mono">{name}</h2>
      {Array.isArray(children) && children.length === 0 ? <p className="cx-heard-none">{none}</p> : <ol>{children}</ol>}
    </section>
  );
}

function Sleeved({ cover, title, sub, time }: { cover: string | null; title: string; sub?: string; time: string }) {
  return (
    <li className="cx-upnext-item">
      <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(cover ?? undefined) }} aria-hidden="true" />
      <span className="cx-upnext-txt">
        <span className="cx-upnext-title">{title}</span>
        {sub && <i className="cx-upnext-artist">{sub}</i>}
      </span>
      <span className="cx-heard-time mono">{time}</span>
    </li>
  );
}

type Share = { key: string; name: string; seconds: number };

function Shares({ of }: { of: Share[] }) {
  const t = useT();
  const most = of[0]?.seconds ?? 0;
  return (
    <>
      {of.slice(0, ROWS).map((share) => (
        <li className="cx-heard-share" key={share.key}>
          <span className="cx-upnext-title">{share.name}</span>
          <span className="cx-heard-time mono">{span(t, share.seconds)}</span>
          <span className="cx-home-room-prog" aria-hidden="true">
            <i style={{ width: `${most > 0 ? (share.seconds / most) * 100 : 0}%` }} />
          </span>
        </li>
      ))}
    </>
  );
}
