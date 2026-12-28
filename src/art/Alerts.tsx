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
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AlertSound, VoiceConfig, VoiceFormat } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Group, SettingsPanel } from '@/art/settings/Panel';
import { Act, Acts, ChoiceRow, Field, Row, Said, Toggle } from '@/art/setup/parts';
import { useApi } from '@/state/ServerContext';

type Kind = 'internal' | 'loxberry-tts' | 'openai-tts';

/** The voice as it is being changed: every field as typed, the voices per language as rows. */
type Draft = {
  kind: Kind;
  loxberry: { host: string; port: string; username: string; password: string; protocol: 'mqtt' | 'mqtts' };
  openai: { baseUrl: string; apiKey: string; model: string; voice: string; format: VoiceFormat; instructions: string; languages: Array<{ code: string; voice: string }> };
  fallback: boolean;
};

const KINDS: Array<{ value: Kind; label: string }> = [
  { value: 'internal', label: 'Built in' },
  { value: 'loxberry-tts', label: 'LoxBerry' },
  { value: 'openai-tts', label: 'OpenAI-compatible' },
];

const FORMATS: Array<{ value: VoiceFormat; label: string }> = ['mp3', 'opus', 'aac', 'flac', 'wav'].map((format) => ({ value: format as VoiceFormat, label: format }));

/** What the alert sounds are called; the server names them by id. */
const SOUND_NAMES: Record<string, string> = {
  alarm: 'Alarm',
  firealarm: 'Fire alarm',
  bell: 'Bell',
  buzzer: 'Buzzer',
  wecker: 'Alarm clock',
  clock: 'Clock',
};

/** A sound of one's own may be any of these; the server refuses the rest. */
const OWN_SOUND_TYPES = '.mp3,.wav,.ogg,.m4a,.aac,.flac';

function soundName(id: string): string {
  return SOUND_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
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
    if (!draft.loxberry.host.trim()) return 'LoxBerry needs the address of its MQTT broker.';
    if (!Number.isInteger(port) || port < 1 || port > 65535) return 'The port is a number from 1 to 65535.';
  }
  if (draft.kind === 'openai-tts' && !isHttpUrl(draft.openai.baseUrl)) return 'The server address starts with http:// or https://.';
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
      return new URL(provider.baseUrl ?? '').host || 'OpenAI-compatible';
    } catch {
      return 'OpenAI-compatible';
    }
  }
  return 'built in';
}

/** A file as base64, as the server takes it. */
function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function AlertsDialog({ open, onClose, tts, saved }: { open: boolean; onClose: () => void; tts: VoiceConfig | undefined; saved: () => Promise<void> }) {
  return (
    <SettingsPanel open={open} onClose={onClose} label="Alerts" title="Alerts" sub="the voice of announcements, and the sounds of alarms">
      <Voice tts={tts} saved={saved} />
      <Sounds open={open} />
      <OwnSound />
    </SettingsPanel>
  );
}

// --- the voice ----------------------------------------------------------------

function Voice({ tts, saved }: { tts: VoiceConfig | undefined; saved: () => Promise<void> }) {
  const api = useApi();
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
    <Group label="Voice">
      <ChoiceRow name="Speaks with" options={KINDS} value={draft.kind} onPick={pick} busy={busy && draft.kind === 'internal'} lead="Announcements and alarms are spoken in this voice. The built-in one needs nothing; the others are a service of your own." />
      {draft.kind === 'loxberry-tts' && (
        <>
          <Field name="MQTT broker" value={loxberry.host} placeholder="loxberry.local" note="the address of LoxBerry's MQTT broker" onSave={(value) => lox('host', value)} />
          <Field name="Port" type="number" value={loxberry.port} placeholder="1883" note="1883 for MQTT, 8883 for MQTTS" onSave={(value) => lox('port', value || '1883')} />
          <ChoiceRow
            name="Connection"
            options={[
              { value: 'mqtt', label: 'MQTT' },
              { value: 'mqtts', label: 'MQTTS' },
            ]}
            value={loxberry.protocol}
            onPick={(protocol) => lox('protocol', protocol)}
            lead="MQTTS when the broker is set up for it."
          />
          <Field name="User" value={loxberry.username} note="when the broker asks for one" onSave={(value) => lox('username', value)} />
          <Field name="Password" type="password" value={loxberry.password} onSave={(value) => lox('password', value)} />
        </>
      )}
      {draft.kind === 'openai-tts' && (
        <>
          <Field name="Server" wide value={openai.baseUrl} placeholder="https://api.openai.com/v1" note="the address of the speech server; without a path, /v1 is assumed" onSave={(value) => oai('baseUrl', value)} />
          <Field name="Key" type="password" value={openai.apiKey} placeholder="not needed on your own network" note="what a paid service asks for" onSave={(value) => oai('apiKey', value)} />
          <Field name="Voice" value={openai.voice} placeholder="alloy" note="as the server names it" onSave={(value) => oai('voice', value)} />
          <Field name="Model" value={openai.model} placeholder={ownHost ? 'gpt-realtime-2.1-mini' : 'tts-1'} note={ownHost ? 'empty for OpenAI itself' : 'most servers take tts-1'} onSave={(value) => oai('model', value)} />
          <ChoiceRow name="Format" options={FORMATS} value={openai.format} onPick={(format) => oai('format', format)} lead={ownHost ? 'OpenAI itself always delivers wav.' : 'mp3 works everywhere.'} />
          <Field name="Speaking style" wide prose value={openai.instructions} placeholder="Speak calmly and clearly, in a friendly tone." note="how announcements should sound: tone, pace, accent" onSave={(value) => oai('instructions', value)} />
          {openai.instructions.trim() && ignoresStyle(openai.baseUrl, openai.model) && <p className="cx-set-say">This model ignores a speaking style. Use one your server says supports it.</p>}
          <Row name="Voice per language" note="the server is never told the language; an announcement in a language listed here takes its voice">
            {openai.languages.map((row, index) => (
              <Row
                key={`${row.code}-${index}`}
                name={row.code}
                note={row.voice}
                act={
                  <Act onClick={() => oai('languages', openai.languages.filter((_, at) => at !== index))} title={`Remove ${row.code}`}>
                    Remove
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
              <input className="cx-sx-input" data-short aria-label="Language code" placeholder="de" value={code} onChange={(event) => setCode(event.target.value)} spellCheck={false} autoCapitalize="none" />
              <input className="cx-sx-input" data-short aria-label="Its voice" placeholder="its voice" value={codeVoice} onChange={(event) => setCodeVoice(event.target.value)} spellCheck={false} autoCapitalize="none" />
              <button className="cx-sx-btn" type="submit" disabled={!code.trim() || !codeVoice.trim()}>
                Add
              </button>
            </form>
          </Row>
        </>
      )}
      {draft.kind !== 'internal' && (
        <>
          <Row
            name="Built in when it fails"
            note="the built-in voice speaks when this one does not answer"
            on={draft.fallback}
            act={<Toggle on={draft.fallback} onChange={(next) => set((now) => ({ ...now, fallback: next }))} title={`Built in when it fails: ${draft.fallback ? 'turn off' : 'turn on'}`} />}
          />
          <div className="cx-sx-ask">
            <p className="cx-set-say">{changed && wrong ? wrong : done && !changed ? 'Saved. Announcements speak in this voice now.' : changed ? 'Not saved yet.' : 'This is the voice in use.'}</p>
            <Btn go onClick={() => void save()} busy={busy} disabled={!changed || Boolean(wrong)}>
              Save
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
    if (same) same.also.push(soundName(sound.id).toLowerCase());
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
      setSaid({ file: sound.filename, text: 'The sound could not be played.' });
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
    <Group label="Alert sounds">
      {sounds === null && !failed && <Row name="Loading" note="the sounds the server came with" />}
      {failed && (
        <Row name="Not loaded" note={failed} act={<Act onClick={() => void load()}>Try again</Act>} />
      )}
      {files.map(({ sound, also }) => (
        <Row
          key={sound.filename}
          name={soundName(sound.id)}
          note={[also.length ? `also the ${also.join(' and ')}` : null, sound.hasBackup ? 'your own' : 'built in'].filter(Boolean).join(' · ')}
          on
          act={
            <Acts>
              <Act onClick={() => play(sound)} disabled={busy !== null} title={`${playing === sound.filename ? 'Stop' : 'Play'} ${soundName(sound.id)}`}>
                {playing === sound.filename ? 'Stop' : 'Play'}
              </Act>
              <Act
                onClick={() => {
                  replacing.current = sound;
                  picker.current?.click();
                }}
                busy={busy === sound.filename}
                disabled={busy !== null}
              >
                Replace
              </Act>
              {sound.hasBackup && (
                <Act onClick={() => void change(sound, () => api.revertAlertSound(sound.id))} disabled={busy !== null}>
                  Built in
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
      setSaid({ ok: true, text: `Stored as Event_Sounds/${file.name}. The Miniserver plays it with audio/grouped/playeventfile/<room~volume>/Event_Sounds/${file.name}.` });
    } catch (err) {
      setSaid({ ok: false, text: refused(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group label="Your own sounds">
      <Row
        name="Add a sound"
        note="for the Miniserver to play, in mp3, wav, ogg, m4a, aac or flac"
        on
        act={
          <Act onClick={() => picker.current?.click()} busy={busy}>
            Choose
          </Act>
        }
      >
        {said ? said.ok ? <p className="cx-set-say">{said.text}</p> : <Said text={said.text} /> : null}
      </Row>
      <input ref={picker} type="file" accept={OWN_SOUND_TYPES} hidden onChange={(event) => void upload(event.target.files?.[0])} />
    </Group>
  );
}
