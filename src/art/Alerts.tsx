/**
 * Alerts: the voice announcements are spoken in, and the sounds of the alarms.
 *
 * Opened from the Alerts row on Server, in the settings panel. Three parts: the voice (the built-in
 * one, LoxBerry's over MQTT, or any server that speaks OpenAI's speech API), the alert sounds the
 * server came with, each to hear, replace and bring back, and sounds of one's own for the
 * Miniserver's `playeventfile`.
 *
 * A voice is a few fields that only work together, so it is changed as a whole and saved with its
 * button; a sound is a file, done the moment it is chosen.
 */
import { PauseGlyph, PlayGlyph } from '@/art/glyphs';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AlertSound, VoiceConfig, VoiceFormat } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Group, SettingsPanel } from '@/art/settings/Panel';
import { Act, Acts, ChoiceRow, Field, Row, Said, Toggle } from '@/art/setup/parts';
import { t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

type Kind = 'internal' | 'loxberry-tts' | 'openai-tts';

/** The voice as it is being changed: every field as typed, the voices per language as rows. */
type Draft = {
  kind: Kind;
  loxberry: { host: string; port: string; username: string; password: string; protocol: 'mqtt' | 'mqtts' };
  openai: { baseUrl: string; apiKey: string; model: string; voice: string; format: VoiceFormat; instructions: string; languages: Array<{ code: string; voice: string }> };
  fallback: boolean;
};

/** The voices to choose from, in the reader's language. */
function kinds(): Array<{ value: Kind; label: string }> {
  return [
    { value: 'internal', label: t('alerts.kinds.internal') },
    { value: 'loxberry-tts', label: 'LoxBerry' },
    { value: 'openai-tts', label: t('alerts.kinds.openai') },
  ];
}

const FORMATS: Array<{ value: VoiceFormat; label: string }> = ['mp3', 'opus', 'aac', 'flac', 'wav'].map((format) => ({ value: format as VoiceFormat, label: format }));

/** The alert sounds that have a name; the server names them by id. */
const SOUND_IDS = ['alarm', 'firealarm', 'bell', 'buzzer', 'wecker', 'clock'] as const;
type SoundId = (typeof SOUND_IDS)[number];
const named = (id: string): id is SoundId => (SOUND_IDS as readonly string[]).includes(id);

/** A sound of one's own may be any of these; the server refuses the rest. */
const OWN_SOUND_TYPES = '.mp3,.wav,.ogg,.m4a,.aac,.flac';

function soundName(id: string): string {
  return named(id) ? t(`alerts.sounds.${id}`) : id.charAt(0).toUpperCase() + id.slice(1);
}

/** A sound's name inside a sentence: `also the alarm clock`. */
function soundNameInline(id: string): string {
  return named(id) ? t(`alerts.soundsInline.${id}`) : soundName(id).toLowerCase();
}

function draftOf(tts: VoiceConfig | undefined): Draft {
  const provider = tts?.provider;
  const draft: Draft = {
    kind: provider?.type ?? 'internal',
    loxberry: { host: '', port: '1883', username: '', password: '', protocol: 'mqtt' },
    openai: { baseUrl: '', apiKey: '', model: '', voice: '', format: 'mp3', instructions: '', languages: [] },
    fallback: tts?.fallbackToInternal !== false,
  };
  if (provider?.type === 'loxberry-tts') {
    draft.loxberry = {
      host: provider.host ?? '',
      port: String(provider.mqttPort ?? 1883),
      username: provider.username ?? '',
      password: provider.password ?? '',
      protocol: provider.protocol === 'mqtts' ? 'mqtts' : 'mqtt',
    };
  }
  if (provider?.type === 'openai-tts') {
    draft.openai = {
      baseUrl: provider.baseUrl ?? '',
      apiKey: provider.apiKey ?? '',
      model: provider.model ?? '',
      voice: provider.voice ?? '',
      format: provider.format ?? 'mp3',
      instructions: provider.instructions ?? '',
      languages: Object.entries(provider.voiceByLanguage ?? {}).map(([code, voice]) => ({ code, voice })),
    };
  }
  return draft;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** OpenAI's own host speaks through its Realtime API and needs no model; mirrors the server. */
function isOpenAiHost(baseUrl: string): boolean {
  try {
    return new URL(baseUrl.trim() || 'https://api.openai.com/v1').hostname.toLowerCase() === 'api.openai.com';
  } catch {
    return false;
  }
}

/** tts-1, and what an empty model falls back to off OpenAI's own host, drops a speaking style. */
function ignoresStyle(baseUrl: string, model: string): boolean {
  const name = model.trim();
  if (/^gpt-realtime/i.test(name)) return false;
  if (isOpenAiHost(baseUrl) && (!name || /^(tts-1|gpt-4o-mini-tts)(-|$)/i.test(name))) return false;
  return /^tts-1(-|$)/i.test(name || 'tts-1');
}

/** Why the draft cannot be saved yet, or null when it can. */
function notReady(draft: Draft): string | null {
  if (draft.kind === 'loxberry-tts') {
    const port = Number(draft.loxberry.port);
    if (!draft.loxberry.host.trim()) return t('alerts.needsBroker');
    if (!Number.isInteger(port) || port < 1 || port > 65535) return t('alerts.portRange');
  }
  if (draft.kind === 'openai-tts' && !isHttpUrl(draft.openai.baseUrl)) return t('alerts.serverAddress');
  return null;
}

function voiceOf(draft: Draft): VoiceConfig {
  if (draft.kind === 'internal') return { provider: { type: 'internal' }, fallbackToInternal: true };
  if (draft.kind === 'loxberry-tts') {
    return {
      provider: {
        type: 'loxberry-tts',
        enabled: true,
        host: draft.loxberry.host.trim(),
        mqttPort: Number(draft.loxberry.port),
        protocol: draft.loxberry.protocol,
        ...(draft.loxberry.username.trim() ? { username: draft.loxberry.username.trim() } : {}),
        ...(draft.loxberry.password ? { password: draft.loxberry.password } : {}),
      },
      fallbackToInternal: draft.fallback,
    };
  }
  const { openai } = draft;
  const languages = Object.fromEntries(openai.languages.filter((row) => row.code.trim() && row.voice.trim()).map((row) => [row.code.trim().toLowerCase(), row.voice.trim()]));
  return {
    provider: {
      type: 'openai-tts',
      enabled: true,
      baseUrl: openai.baseUrl.trim(),
      format: openai.format,
      ...(openai.apiKey.trim() ? { apiKey: openai.apiKey.trim() } : {}),
      ...(openai.model.trim() ? { model: openai.model.trim() } : {}),
      ...(openai.voice.trim() ? { voice: openai.voice.trim() } : {}),
      ...(openai.instructions.trim() ? { instructions: openai.instructions.trim() } : {}),
      ...(Object.keys(languages).length ? { voiceByLanguage: languages } : {}),
    },
    fallbackToInternal: draft.fallback,
  };
}

/** The voice in a few words, for the Alerts row and the panel's head. */
export function voiceWord(tts: VoiceConfig | undefined): string {
  const provider = tts?.provider;
  if (provider?.type === 'loxberry-tts') return 'LoxBerry';
  if (provider?.type === 'openai-tts') {
    try {
      return new URL(provider.baseUrl ?? '').host || t('alerts.kinds.openai');
    } catch {
      return t('alerts.kinds.openai');
    }
  }
  return t('alerts.builtInWord');
}

/** A file as base64, as the server takes it. */
function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error(t('alerts.fileUnreadable')));
    reader.readAsDataURL(file);
  });
}

export function AlertsDialog({ open, onClose, tts, saved }: { open: boolean; onClose: () => void; tts: VoiceConfig | undefined; saved: () => Promise<void> }) {
  const t = useT();
  return (
    <SettingsPanel open={open} onClose={onClose} label={t('alerts.title')} title={t('alerts.title')} sub={t('alerts.sub')}>
      <Voice tts={tts} saved={saved} />
      <Sounds open={open} />
      <OwnSound />
    </SettingsPanel>
  );
}

// --- the voice ----------------------------------------------------------------

function Voice({ tts, saved }: { tts: VoiceConfig | undefined; saved: () => Promise<void> }) {
  const api = useApi();
  const t = useT();
  const stored = JSON.stringify(tts ?? null);
  const [draft, setDraft] = useState<Draft>(() => draftOf(tts));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState('');
  const [codeVoice, setCodeVoice] = useState('');

  /* What the server holds comes back in whenever it changes there. */
  useEffect(() => setDraft(draftOf(tts)), [stored]); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = JSON.stringify(voiceOf(draft)) !== JSON.stringify(voiceOf(draftOf(tts)));
  const wrong = notReady(draft);
  const set = (change: (draft: Draft) => Draft): void => {
    setDone(false);
    setDraft(change);
  };
  const lox = (field: keyof Draft['loxberry'], value: string): void => set((now) => ({ ...now, loxberry: { ...now.loxberry, [field]: value } }));
  const oai = <K extends keyof Draft['openai']>(field: K, value: Draft['openai'][K]): void => set((now) => ({ ...now, openai: { ...now.openai, [field]: value } }));

  const save = async (next: Draft = draft): Promise<void> => {
    if (notReady(next)) return;
    setBusy(true);
    setSaid(null);
    try {
      await api.saveVoice(voiceOf(next));
      await saved();
      setDone(true);
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(false);
    }
  };

  /* The built-in voice needs nothing more, so choosing it is saving it. */
  const pick = (kind: Kind): void => {
    const next = { ...draft, kind };
    set(() => next);
    if (kind === 'internal') void save(next);
  };

  const { openai, loxberry } = draft;
  const ownHost = isOpenAiHost(openai.baseUrl);
  return (
    <Group label={t('alerts.voice.group')}>
      <ChoiceRow name={t('alerts.voice.speaksWith')} options={kinds()} value={draft.kind} onPick={pick} busy={busy && draft.kind === 'internal'} lead={t('alerts.voice.speaksWithLead')} />
      {draft.kind === 'loxberry-tts' && (
        <>
          <Field name={t('alerts.voice.broker')} value={loxberry.host} placeholder="loxberry.local" note={t('alerts.voice.brokerNote')} onSave={(value) => lox('host', value)} />
          <Field name={t('alerts.voice.port')} type="number" value={loxberry.port} placeholder="1883" note={t('alerts.voice.portNote')} onSave={(value) => lox('port', value || '1883')} />
          <ChoiceRow
            name={t('alerts.voice.connection')}
            options={[
              { value: 'mqtt', label: 'MQTT' },
              { value: 'mqtts', label: 'MQTTS' },
            ]}
            value={loxberry.protocol}
            onPick={(protocol) => lox('protocol', protocol)}
            lead={t('alerts.voice.connectionLead')}
          />
          <Field name={t('alerts.voice.user')} value={loxberry.username} note={t('alerts.voice.userNote')} onSave={(value) => lox('username', value)} />
          <Field name={t('alerts.voice.password')} type="password" value={loxberry.password} onSave={(value) => lox('password', value)} />
        </>
      )}
      {draft.kind === 'openai-tts' && (
        <>
          <Field name={t('alerts.voice.server')} wide value={openai.baseUrl} placeholder="https://api.openai.com/v1" note={t('alerts.voice.serverNote')} onSave={(value) => oai('baseUrl', value)} />
          <Field name={t('alerts.voice.key')} type="password" value={openai.apiKey} placeholder={t('alerts.voice.keyPlaceholder')} note={t('alerts.voice.keyNote')} onSave={(value) => oai('apiKey', value)} />
          <Field name={t('alerts.voice.voice')} value={openai.voice} placeholder="alloy" note={t('alerts.voice.voiceNote')} onSave={(value) => oai('voice', value)} />
          <Field name={t('alerts.voice.model')} value={openai.model} placeholder={ownHost ? 'gpt-realtime-2.1-mini' : 'tts-1'} note={t(ownHost ? 'alerts.voice.modelOwn' : 'alerts.voice.modelOther')} onSave={(value) => oai('model', value)} />
          <ChoiceRow name={t('alerts.voice.format')} options={FORMATS} value={openai.format} onPick={(format) => oai('format', format)} lead={t(ownHost ? 'alerts.voice.formatOwn' : 'alerts.voice.formatOther')} />
          <Field name={t('alerts.voice.style')} wide value={openai.instructions} placeholder={t('alerts.voice.stylePlaceholder')} note={t('alerts.voice.styleNote')} onSave={(value) => oai('instructions', value)} />
          {openai.instructions.trim() && ignoresStyle(openai.baseUrl, openai.model) && <p className="cx-set-say">{t('alerts.voice.styleIgnored')}</p>}
          <Row name={t('alerts.voice.perLanguage')} note={t('alerts.voice.perLanguageNote')}>
            {openai.languages.map((row, index) => (
              <Row
                key={`${row.code}-${index}`}
                name={row.code}
                note={row.voice}
                act={
                  <Act onClick={() => oai('languages', openai.languages.filter((_, at) => at !== index))} title={t('alerts.voice.removeCode', { code: row.code })}>
                    {t('alerts.voice.remove')}
                  </Act>
                }
              />
            ))}
            <form
              className="cx-sx-inline"
              onSubmit={(event) => {
                event.preventDefault();
                if (!code.trim() || !codeVoice.trim()) return;
                oai('languages', [...openai.languages, { code: code.trim().toLowerCase(), voice: codeVoice.trim() }]);
                setCode('');
                setCodeVoice('');
              }}
            >
              <input className="cx-sx-input" data-short aria-label={t('alerts.voice.languageCode')} placeholder="de" value={code} onChange={(event) => setCode(event.target.value)} spellCheck={false} autoCapitalize="none" />
              <input className="cx-sx-input" data-short aria-label={t('alerts.voice.itsVoice')} placeholder={t('alerts.voice.itsVoicePlaceholder')} value={codeVoice} onChange={(event) => setCodeVoice(event.target.value)} spellCheck={false} autoCapitalize="none" />
              <button className="cx-sx-btn" type="submit" disabled={!code.trim() || !codeVoice.trim()}>
                {t('alerts.voice.add')}
              </button>
            </form>
          </Row>
        </>
      )}
      {draft.kind !== 'internal' && (
        <>
          <Row
            name={t('alerts.voice.fallback')}
            note={t('alerts.voice.fallbackNote')}
            on={draft.fallback}
            act={<Toggle on={draft.fallback} onChange={(next) => set((now) => ({ ...now, fallback: next }))} title={t(draft.fallback ? 'alerts.voice.turnOff' : 'alerts.voice.turnOn', { name: t('alerts.voice.fallback') })} />}
          />
          <div className="cx-sx-ask">
            <p className="cx-set-say">{changed && wrong ? wrong : done && !changed ? t('alerts.voice.saved') : changed ? t('alerts.voice.notSaved') : t('alerts.voice.inUse')}</p>
            <Btn go onClick={() => void save()} busy={busy} disabled={!changed || Boolean(wrong)}>
              {t('alerts.voice.save')}
            </Btn>
          </div>
        </>
      )}
      <Said text={said} />
    </Group>
  );
}

// --- the alert sounds -------------------------------------------------------------

function Sounds({ open }: { open: boolean }) {
  const api = useApi();
  const t = useT();
  const [sounds, setSounds] = useState<AlertSound[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ file: string; text: string } | null>(null);
  const [stamp, setStamp] = useState(() => Date.now());
  const audio = useRef<HTMLAudioElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const replacing = useRef<AlertSound | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      setSounds(await api.alertSounds());
      setFailed(null);
    } catch (err) {
      setFailed(refused(err));
    }
  }, [api]);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  /* Nothing plays on once the panel is gone. */
  useEffect(
    () => () => {
      audio.current?.pause();
    },
    [],
  );
  useEffect(() => {
    if (!open) {
      audio.current?.pause();
      setPlaying(null);
    }
  }, [open]);

  /* One row per file: the alarm clock and the clock sound as the buzzer does, so they stand with it. */
  const files = (sounds ?? []).reduce<Array<{ sound: AlertSound; also: string[] }>>((rows, sound) => {
    const same = rows.find((row) => row.sound.filename === sound.filename);
    if (same) same.also.push(soundNameInline(sound.id));
    else rows.push({ sound, also: [] });
    return rows;
  }, []);

  const play = (sound: AlertSound): void => {
    if (playing === sound.filename) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const next = new Audio(`${api.fileUrl(sound.url)}?v=${stamp}`);
    next.onended = () => setPlaying((now) => (now === sound.filename ? null : now));
    next.onerror = () => {
      setPlaying(null);
      setSaid({ file: sound.filename, text: t('alerts.alertSounds.notPlayed') });
    };
    audio.current = next;
    setPlaying(sound.filename);
    setSaid(null);
    void next.play().catch(() => setPlaying(null));
  };

  const change = async (sound: AlertSound, does: () => Promise<void>): Promise<void> => {
    audio.current?.pause();
    setPlaying(null);
    setBusy(sound.filename);
    setSaid(null);
    try {
      await does();
      setStamp(Date.now());
      await load();
    } catch (err) {
      setSaid({ file: sound.filename, text: refused(err) });
    } finally {
      setBusy(null);
    }
  };

  const replaceWith = async (file: File | undefined): Promise<void> => {
    const sound = replacing.current;
    if (picker.current) picker.current.value = '';
    if (!file || !sound) return;
    await change(sound, async () => api.replaceAlertSound(sound.id, await base64Of(file)));
  };

  return (
    <Group label={t('alerts.alertSounds.group')}>
      {sounds === null && !failed && <Row name={t('alerts.alertSounds.loading')} note={t('alerts.alertSounds.loadingNote')} />}
      {failed && (
        <Row name={t('alerts.alertSounds.notLoaded')} note={failed} act={<Act onClick={() => void load()}>{t('alerts.alertSounds.tryAgain')}</Act>} />
      )}
      {files.map(({ sound, also }) => (
        <Row
          key={sound.filename}
          lead={
            <button
              type="button"
              className="cx-sx-play"
              onClick={() => play(sound)}
              disabled={busy !== null}
              aria-label={t(playing === sound.filename ? 'alerts.alertSounds.stopName' : 'alerts.alertSounds.playName', { name: soundName(sound.id) })}
            >
              {playing === sound.filename ? <PauseGlyph size={15} /> : <PlayGlyph size={15} />}
            </button>
          }
          name={soundName(sound.id)}
          note={[also.length ? t('alerts.alertSounds.also', { names: also.reduce((first, second) => t('alerts.alertSounds.and', { first, second })) }) : null, t(sound.hasBackup ? 'alerts.alertSounds.yourOwn' : 'alerts.alertSounds.builtIn')].filter(Boolean).join(' · ')}
          on
          act={
            <Acts>
              <Act
                quiet
                onClick={() => {
                  replacing.current = sound;
                  picker.current?.click();
                }}
                busy={busy === sound.filename}
                disabled={busy !== null}
              >
                {t('alerts.alertSounds.replace')}
              </Act>
              {sound.hasBackup && (
                <Act quiet onClick={() => void change(sound, () => api.revertAlertSound(sound.id))} disabled={busy !== null}>
                  {t('alerts.alertSounds.builtInAct')}
                </Act>
              )}
            </Acts>
          }
        >
          {said?.file === sound.filename ? <Said text={said.text} /> : null}
        </Row>
      ))}
      <input ref={picker} type="file" accept="audio/mpeg,.mp3" hidden onChange={(event) => void replaceWith(event.target.files?.[0])} />
    </Group>
  );
}

// --- sounds of one's own -------------------------------------------------------------

function OwnSound() {
  const api = useApi();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const upload = async (file: File | undefined): Promise<void> => {
    if (picker.current) picker.current.value = '';
    if (!file) return;
    setBusy(true);
    setSaid(null);
    try {
      await api.uploadEventSound(file.name, await base64Of(file));
      setSaid({ ok: true, text: t('alerts.own.stored', { file: file.name }) });
    } catch (err) {
      setSaid({ ok: false, text: refused(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group label={t('alerts.own.group')}>
      <Row
        name={t('alerts.own.add')}
        note={t('alerts.own.addNote')}
        on
        act={
          <Act onClick={() => picker.current?.click()} busy={busy}>
            {t('alerts.own.choose')}
          </Act>
        }
      >
        {said ? said.ok ? <p className="cx-set-say">{said.text}</p> : <Said text={said.text} /> : null}
      </Row>
      <input ref={picker} type="file" accept={OWN_SOUND_TYPES} hidden onChange={(event) => void upload(event.target.files?.[0])} />
    </Group>
  );
}
