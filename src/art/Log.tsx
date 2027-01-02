/**
 * The server's log, in the settings panel: its last stretch, then each line as it is written, to
 * read along, narrow down and hand over in a bug report.
 *
 * Opened from the Log row on the Server page (`Server`). It follows the newest line until the
 * reader scrolls up to read, and takes up following again at the way back down. Debug and finer
 * are left out until asked for: they are for whoever chases a bug, and drown the rest.
 *
 * Everything comes in while this is open. What goes wrong with nobody looking is caught by having the
 * server keep more for a day; what it kept is in the download, whole.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { copy } from '@/art/FirstMusic';
import { Btn, SettingsPanel } from '@/art/settings/Panel';
import { locale, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';
import type { LogDetail } from '@/api/client';
import { Choose } from '@/art/setup/parts';

type Level = 'error' | 'warn' | 'info' | 'debug' | 'spam';

const LEVELS: Level[] = ['error', 'warn', 'info', 'debug', 'spam'];

/** What is kept in the page, of the server's text: enough for a bug report, not the whole day. */
const KEEP_CHARS = 400_000;
/** What is drawn at most; the rest is still in a copy or a download. */
const DRAWN = 1500;

const DETAILS: LogDetail['level'][] = ['info', 'debug', 'spam'];

const ALIASES: Record<string, Level> = { fatal: 'error', error: 'error', err: 'error', warning: 'warn', warn: 'warn', info: 'info', notice: 'info', debug: 'debug', trace: 'spam', spam: 'spam' };

type Line = { n: number; raw: string; time: string; level: Level | null; module: string; message: string };

const two = (value: number): string => String(value).padStart(2, '0');

/**
 * One line, as the server writes it: `[2026-12-28T15:14:45.991Z][WARN][Zones|…] [ctx] message`.
 * The time is the reader's own clock: the server stamps in UTC, which would run hours beside every
 * other time on the screen.
 */
function readLine(raw: string, n: number): Line {
  let rest = raw.trimEnd();
  let time = '';
  const stamp = rest.match(/^\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d+))?(?:Z|[+-]\d{2}:?\d{2})?)\]\s*/);
  if (stamp?.[1]) {
    const at = Date.parse(stamp[1]);
    if (!Number.isNaN(at)) {
      const date = new Date(at);
      time = `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}${stamp[2] ? `.${stamp[2].slice(0, 3)}` : ''}`;
    }
    rest = rest.slice(stamp[0].length);
  }
  let level: Level | null = null;
  const said = rest.match(/^\[?(ERROR|WARN|WARNING|INFO|DEBUG|TRACE|SPAM|FATAL|ERR|NOTICE)\]?:?\s*/i);
  if (said?.[1]) {
    level = ALIASES[said[1].toLowerCase()] ?? null;
    rest = rest.slice(said[0].length);
  }
  let module = '';
  const by = rest.match(/^\[([^\]]+)\]\s*/);
  if (by?.[1]) {
    module = by[1];
    rest = rest.slice(by[0].length);
  }
  return { n, raw, time, level, module, message: rest };
}

export function LogPanel({ open, onClose, foot }: { open: boolean; onClose: () => void; /** What stands under the log. */ foot?: ReactNode }) {
  const api = useApi();
  const t = useT();
  const [text, setText] = useState('');
  const [read, setRead] = useState<'loading' | 'read' | string>('loading');
  const [live, setLive] = useState(false);
  const [following, setFollowing] = useState(true);
  const [shown, setShown] = useState<Set<Level>>(() => new Set(['error', 'warn', 'info']));
  const [word, setWord] = useState('');
  const [copied, setCopied] = useState(false);
  const [detail, setDetail] = useState<LogDetail | null>(null);
  const [refused, setRefused] = useState(false);
  const lines = useRef<HTMLDivElement>(null);
  /* A scroll the page made itself is no reader scrolling up. */
  const own = useRef(false);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setRead('loading');
    setRefused(false);
    setFollowing(true);
    api
      .logText()
      .then((answer) => {
        if (!live) return;
        setText(answer.missing ? '' : (answer.log ?? '').replace(/\r\n/g, '\n').slice(-KEEP_CHARS));
        setDetail(answer.detail ?? null);
        setRead('read');
      })
      .catch((err: unknown) => live && setRead(err instanceof Error ? err.message : t('log.unreadable')));
    const stream = api.logStream();
    stream.addEventListener('open', () => setLive(true));
    stream.addEventListener('error', () => setLive(false));
    stream.addEventListener('message', (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data || '{}') as { line?: string; formatted?: string; message?: string };
        const line = payload.line ?? payload.formatted ?? payload.message ?? '';
        if (!line) return;
        setText((now) => {
          const next = now && !now.endsWith('\n') ? `${now}\n${line}` : `${now}${line}`;
          return next.length > KEEP_CHARS ? next.slice(next.indexOf('\n', next.length - KEEP_CHARS) + 1) : next;
        });
      } catch {
        // A line that is no JSON is no line.
      }
    });
    return () => {
      live = false;
      stream.close();
      setLive(false);
    };
  }, [open, api, t]);

  const all = useMemo(() => text.split('\n').filter(Boolean).map(readLine), [text]);
  const needle = word.trim().toLowerCase();
  const visible = useMemo(() => all.filter((line) => line.level !== null && shown.has(line.level) && (!needle || line.raw.toLowerCase().includes(needle))), [all, shown, needle]);
  const drawn = visible.length > DRAWN ? visible.slice(-DRAWN) : visible;

  /* Following: the newest line stays in view as lines come. */
  useEffect(() => {
    const box = lines.current;
    if (!following || !box) return;
    own.current = true;
    box.scrollTop = box.scrollHeight;
    const frame = window.requestAnimationFrame(() => {
      own.current = false;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [drawn.length, following, open]);

  const scrolled = (): void => {
    const box = lines.current;
    if (own.current || !box) return;
    const down = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    if (down !== following) setFollowing(down);
  };

  const flip = (level: Level): void =>
    setShown((now) => {
      const next = new Set(now);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });

  const keep = (level: LogDetail['level']): void => {
    setRefused(false);
    void api
      .setLogDetail(level)
      .then(setDetail)
      .catch(() => setRefused(true));
  };

  /* The server has more than the page holds; what the page holds is there when it does not answer. */
  const download = async (): Promise<void> => {
    const whole = await api.logText().then((answer) => answer.log || text, () => text);
    const url = URL.createObjectURL(new Blob([whole], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `sonn-log-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const count = t('log.lines', { count: all.length });
  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label={t('log.title')}
      foot={foot}
      title={t('log.title')}
      sub={t(live ? (following ? 'log.following' : 'log.paused') : 'log.notReceiving', { lines: count })}
      acts={
        <>
          <Btn quiet onClick={() => void copy(visible.map((line) => line.raw).join('\n')).then(setCopied)} disabled={visible.length === 0}>
            {t(copied ? 'log.copied' : 'log.copy')}
          </Btn>
          <Btn quiet onClick={() => void download()} disabled={!text}>
            {t('log.download')}
          </Btn>
        </>
      }
    >
      <div className="cx-log">
        <div className="cx-log-bar">
          <input
            className="cx-sx-input"
            type="search"
            aria-label={t('log.find')}
            placeholder={t('log.find')}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={word}
            onChange={(event) => {
              setCopied(false);
              setWord(event.target.value);
            }}
          />
          <div className="cx-sx-choose" role="group" aria-label={t('log.which')}>
            {LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                className="cx-sx-opt"
                aria-pressed={shown.has(level)}
                data-on={shown.has(level) || undefined}
                onClick={() => {
                  setCopied(false);
                  flip(level);
                }}
              >
                {t(`log.levels.${level}`)}
              </button>
            ))}
          </div>
          {detail && (
            <div className="cx-log-keep">
              <span className="cx-log-keep-name">{t('log.keep')}</span>
              <Choose options={DETAILS.map((level) => ({ value: level, label: t(`log.keeps.${level}`) }))} value={detail.level} onPick={(level) => level !== detail.level && keep(level)} />
              <p className="cx-log-keep-say" role="status">
                {refused
                  ? t('log.keepRefused')
                  : detail.until === null
                    ? t('log.keepWhy')
                    : t('log.keepUntil', { when: new Date(detail.until).toLocaleString(locale(), { weekday: 'long', hour: '2-digit', minute: '2-digit' }) })}
              </p>
            </div>
          )}
        </div>
        <div className="cx-log-lines" ref={lines} onScroll={scrolled} aria-label={t('log.theLog')} aria-live="off">
          {drawn.length === 0 ? (
            <p className="cx-log-none">{read === 'loading' ? t('log.reading') : read !== 'read' ? read : t(text ? 'log.noMatch' : 'log.empty')}</p>
          ) : (
            <>
              {visible.length > DRAWN && <p className="cx-log-none">{t('log.newest', { drawn: DRAWN.toLocaleString(locale()), total: visible.length.toLocaleString(locale()) })}</p>}
              {drawn.map((line) => (
                <div key={`${line.n}-${line.raw.length}`} className="cx-log-line" data-level={line.level ?? undefined}>
                  <span className="cx-log-time">{line.time}</span>
                  {(line.level === 'error' || line.level === 'warn') && <span className="cx-log-level">{t(line.level === 'error' ? 'log.levelError' : 'log.levelWarn')}</span>}
                  {line.module && <span className="cx-log-module">{line.module}</span>}
                  <span className="cx-log-msg">{line.message}</span>
                </div>
              ))}
            </>
          )}
        </div>
        {!following && drawn.length > 0 && (
          <button type="button" className="cx-log-down" onClick={() => setFollowing(true)}>
            {t('log.newestLine')}
          </button>
        )}
      </div>
    </SettingsPanel>
  );
}
