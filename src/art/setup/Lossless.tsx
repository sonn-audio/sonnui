/**
 * Lossless on an Apple Music account (`ServicePage`): a switch. Switching it on asks for the sonn-fairplay
 * package when the server has none, as its `.tgz`, and then signs an Apple ID in on the server, which takes
 * its password once and then the code Apple shows on its devices; off, the server forgets it.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, type LosslessStatus, type LosslessStep } from '@/api/client';
import { Go, Waiting } from '@/art/FirstMusic';
import { Group } from '@/art/settings/Panel';
import { Act, Row, Said, Toggle, refused, useChange } from '@/art/setup/parts';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

type Failed = Extract<LosslessStep, { state: 'failed' }>['reason'];
type Code = Extract<LosslessStep, { state: 'code' }>;

const REASONS: Record<Failed, `lossless.failed.${Failed}`> = {
  refused: 'lossless.failed.refused',
  code: 'lossless.failed.code',
  later: 'lossless.failed.later',
  gone: 'lossless.failed.gone',
  unavailable: 'lossless.failed.unavailable',
  failed: 'lossless.failed.failed',
};

export function Lossless() {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [status, setStatus] = useState<LosslessStatus | null>(null);
  const [signing, setSigning] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const read = useCallback(
    () =>
      api
        .lossless()
        .then(setStatus)
        // A server from before this has no such question.
        .catch(() => setStatus(null)),
    [api],
  );
  useEffect(() => void read(), [read]);

  if (!status) return null;
  const install = (file: File): void =>
    void run('package', async () => {
      try {
        setStatus(await api.losslessPackage(file));
      } catch (err) {
        if (err instanceof ApiError && err.code === 'not-the-fairplay-package') throw new ApiError(err.status, err.code, t('lossless.notThePackage'));
        throw err;
      }
    });
  const note = !status.on ? t('lossless.off') : status.expired ? t('lossless.expired') : t('lossless.on');

  return (
    <Group label={t('servicePage.sound')}>
      <Row
        big
        name={t('lossless.name')}
        note={note}
        act={
          <Toggle
            on={status.on}
            busy={busy === 'off'}
            onChange={(on) => {
              if (on) setSigning((was) => !was);
              else {
                setSigning(false);
                void run('off', async () => setStatus(await api.losslessOff()));
              }
            }}
          />
        }
      >
        {status.on && status.expired && !signing && <Act onClick={() => setSigning(true)}>{t('servicePage.signInAgain')}</Act>}
        {signing && !status.available && (
          <div className="cx-sx-signin cx-sx-form">
            <span className="cx-first-say">{t('lossless.needsPackage')}</span>
            <span className="cx-sx-pair">
              <Go onClick={() => picker.current?.click()} disabled={busy === 'package'}>
                {t('lossless.choose')}
              </Go>
              <button type="button" className="cx-sx-btn" data-quiet onClick={() => setSigning(false)}>
                {t('firstMusic.cancel')}
              </button>
            </span>
            {said?.what === 'package' && <Said text={said.text} />}
          </div>
        )}
        {signing && status.available && (!status.on || status.expired) && (
          <AppleId
            email={status.email ?? ''}
            onIn={() => {
              setSigning(false);
              void read();
            }}
            onLeave={() => setSigning(false)}
          />
        )}
      </Row>
      {said?.what === 'off' && <Said text={said.text} />}
      {status.available && !signing && (
        <p className="cx-svc-fine">
          {status.on && status.email && <span>{status.email}</span>}
          <span>{status.version ? t('lossless.packageVersion', { version: status.version }) : t('lossless.package')}</span>
          <Act quiet onClick={() => picker.current?.click()} busy={busy === 'package'}>
            {t('lossless.replace')}
          </Act>
        </p>
      )}
      {status.available && said?.what === 'package' && <Said text={said.text} />}
      <input
        ref={picker}
        type="file"
        accept=".tgz,.gz,.tar,application/gzip"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          if (chosen) install(chosen);
        }}
      />
    </Group>
  );
}

/** The Apple ID and its password, then the code. */
function AppleId({ email: known, onIn, onLeave }: { email: string; onIn: () => void; onLeave: () => void }) {
  const api = useApi();
  const t = useT();
  const [email, setEmail] = useState(known);
  const [password, setPassword] = useState('');
  const [asked, setAsked] = useState<Code | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  /* The sign-in waiting for its code, given up at the server when this goes. */
  const waiting = useRef<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (waiting.current) void api.losslessCancel(waiting.current).catch(() => undefined);
    };
  }, [api]);

  const send = async (event: FormEvent, ask: () => Promise<LosslessStep>): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setSaid(null);
    try {
      const step = await ask();
      waiting.current = step.state === 'code' ? step.loginId : null;
      if (!live.current) {
        if (waiting.current) void api.losslessCancel(waiting.current).catch(() => undefined);
        return;
      }
      setCode('');
      if (step.state === 'done') {
        onIn();
        return;
      }
      if (step.state === 'code') {
        // Not needed any more, so not kept in the page either.
        setPassword('');
        setAsked(step);
        if (step.retry) setSaid(t('lossless.wrongCode'));
      } else {
        setAsked(null);
        setSaid(t(REASONS[step.reason]));
      }
    } catch (err) {
      if (live.current) setSaid(refused(err));
    } finally {
      if (live.current) setBusy(false);
    }
  };

  const leave = (
    <button type="button" className="cx-sx-btn" data-quiet onClick={onLeave}>
      {t('firstMusic.cancel')}
    </button>
  );

  if (asked) {
    const whole = code.replace(/\s/g, '').length === asked.digits;
    return (
      <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void send(event, () => api.losslessCode(asked.loginId, code))} data-busy={busy || undefined}>
        <span className="cx-first-say">{t('lossless.codeSay', { digits: String(asked.digits) })}</span>
        <input
          key="code"
          className="cx-sx-input"
          aria-label={t('lossless.code')}
          placeholder={t('lossless.code')}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          disabled={busy}
          onChange={(event) => setCode(event.target.value)}
        />
        <span className="cx-sx-pair">
          <Go submit disabled={!whole || busy}>
            {t('servicePage.signIn')}
          </Go>
          {leave}
        </span>
        {busy && <Waiting>{t('lossless.signingIn')}</Waiting>}
        <Said text={said} />
      </form>
    );
  }
  return (
    <form className="cx-sx-signin cx-sx-form" onSubmit={(event) => void send(event, () => api.losslessSignIn(email.trim(), password))} data-busy={busy || undefined}>
      <span className="cx-first-say">{t('lossless.say')}</span>
      <input
        className="cx-sx-input"
        type="email"
        aria-label={t('lossless.appleId')}
        placeholder={t('lossless.appleId')}
        autoComplete="off"
        autoFocus={!known}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        value={email}
        disabled={busy}
        onChange={(event) => setEmail(event.target.value)}
      />
      <input
        className="cx-sx-input"
        type="password"
        aria-label={t('firstMusic.server.password')}
        placeholder={t('firstMusic.server.passwordPlaceholder')}
        autoComplete="off"
        autoFocus={known !== ''}
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <span className="cx-sx-pair">
        <Go submit disabled={!email.trim() || !password || busy}>
          {t('servicePage.signIn')}
        </Go>
        {leave}
      </span>
      {busy && <Waiting>{t('lossless.signingIn')}</Waiting>}
      <Said text={said} />
    </form>
  );
}
