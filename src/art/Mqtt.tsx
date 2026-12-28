/**
 * MQTT, in the settings panel: what each room plays published to a broker, and commands taken back,
 * so home automation shows and steers it.
 *
 * Opened from its row among the ways in on the Server page (`Server`). A broker address saves
 * without complaint and then connects, or does not, so the head says which, asked again while the
 * panel is open. The broker's details are one form, saved together; switching it on and sending
 * the playing time are switches that act at once.
 */
import { useCallback, useEffect, useState } from 'react';
import type { MqttStatus } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { MqttGlyph } from '@/art/glyphs';
import { Btn, Group, SettingsPanel } from '@/art/settings/Panel';
import { Choose, Row, Said, Toggle } from '@/art/setup/parts';
import { t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** How often the connection is asked after while the panel is open. */
const POLL_MS = 4000;

type Draft = { host: string; port: string; protocol: 'mqtt' | 'mqtts'; username: string; password: string; topicPrefix: string };

function draftOf(status: MqttStatus | null): Draft {
  return {
    host: status?.host ?? '',
    port: status?.port ? String(status.port) : '',
    protocol: status?.protocol ?? 'mqtt',
    username: status?.username ?? '',
    password: '',
    topicPrefix: status?.topicPrefix ?? '',
  };
}

/** What a row on the Server page says of it. */
export function mqttWord(status: MqttStatus | null): string {
  if (!status?.enabled) return t('mqtt.forHomeAutomation');
  return status.connected ? t('mqtt.connectedTo', { host: status.host }) : status.lastError ? t('mqtt.notConnectedError', { error: status.lastError }) : t('mqtt.notConnected');
}

export function MqttPanel({ open, onClose, changed }: { open: boolean; onClose: () => void; changed: (status: MqttStatus) => void }) {
  const api = useApi();
  const t = useT();
  const [status, setStatus] = useState<MqttStatus | null>(null);
  const [draft, setDraft] = useState<Draft>(draftOf(null));
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const took = useCallback(
    (next: MqttStatus): void => {
      setStatus(next);
      changed(next);
    },
    [changed],
  );

  useEffect(() => {
    if (!open) return;
    setSaid(null);
    api
      .mqtt()
      .then((next) => {
        took(next);
        setDraft(draftOf(next));
      })
      .catch((err: unknown) => setSaid(refused(err)));
  }, [open, api, took]);

  /* While it publishes, whether it is connected: the form is left as it is typed. */
  const publishing = open && status?.enabled === true;
  useEffect(() => {
    if (!publishing) return undefined;
    const every = window.setInterval(() => {
      api
        .mqtt()
        .then(took)
        .catch(() => undefined);
    }, POLL_MS);
    return () => window.clearInterval(every);
  }, [publishing, api, took]);

  const write = async (what: string, change: Parameters<typeof api.saveMqtt>[0], after?: (next: MqttStatus) => void): Promise<void> => {
    setBusy(what);
    setSaid(null);
    try {
      const next = await api.saveMqtt(change);
      took(next);
      after?.(next);
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(null);
    }
  };

  const saved = draftOf(status);
  const changedForm =
    draft.host.trim() !== saved.host ||
    draft.port.trim() !== saved.port ||
    draft.protocol !== saved.protocol ||
    draft.username.trim() !== saved.username ||
    draft.topicPrefix.trim() !== saved.topicPrefix ||
    draft.password !== '';
  const save = (): Promise<void> =>
    write(
      'broker',
      {
        host: draft.host.trim(),
        port: draft.port.trim() ? Number(draft.port.trim()) : null,
        protocol: draft.protocol,
        username: draft.username.trim(),
        ...(draft.password ? { password: draft.password } : {}),
        topicPrefix: draft.topicPrefix.trim(),
      },
      (next) => setDraft(draftOf(next)),
    );
  const set = (change: Partial<Draft>): void => setDraft((now) => ({ ...now, ...change }));

  const state =
    status === null
      ? null
      : !status.enabled
        ? { text: t('mqtt.off'), ok: false }
        : status.connected
          ? { text: t('mqtt.connected', { count: status.published }), ok: true }
          : { text: status.lastError ?? t('mqtt.notConnectedBroker'), ok: false };

  return (
    <SettingsPanel open={open} onClose={onClose} label="MQTT" mark={<MqttGlyph size={22} />} title="MQTT" state={state}>
      <Group>
        <Row
          name={t('mqtt.publish')}
          note={t('mqtt.publishNote')}
          act={
            <Toggle
              on={status?.enabled === true}
              onChange={(enabled) => void write('on', { enabled })}
              busy={busy === 'on'}
              disabled={status === null || (busy !== null && busy !== 'on')}
              title={t(status?.enabled ? 'mqtt.stopPublishing' : 'mqtt.startPublishing')}
            />
          }
        />
        {status?.enabled && (
          <Row
            name={t('mqtt.progress')}
            note={t('mqtt.progressNote')}
            act={
              <Toggle
                on={status.publishProgress}
                onChange={(publishProgress) => void write('progress', { publishProgress })}
                busy={busy === 'progress'}
                disabled={busy !== null && busy !== 'progress'}
              />
            }
          />
        )}
      </Group>
      <Said text={said} />

      {status && (
        <>
          <Group label={t('mqtt.broker')}>
            <Row name={t('mqtt.address')} note={t('mqtt.addressNote')}>
              <div className="cx-sx-inline">
                <input
                  className="cx-sx-input"
                  aria-label={t('mqtt.brokerAddress')}
                  placeholder="192.168.1.10"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={draft.host}
                  onChange={(event) => set({ host: event.target.value })}
                />
                <input
                  className="cx-sx-input"
                  data-port
                  inputMode="numeric"
                  aria-label={t('mqtt.port')}
                  placeholder={draft.protocol === 'mqtts' ? '8883' : '1883'}
                  value={draft.port}
                  onChange={(event) => set({ port: event.target.value })}
                />
              </div>
            </Row>
            <Row name={t('mqtt.connection')}>
              <Choose
                options={[
                  { value: 'mqtt', label: t('mqtt.plain') },
                  { value: 'mqtts', label: t('mqtt.overTls') },
                ]}
                value={draft.protocol}
                onPick={(protocol) => set({ protocol })}
              />
            </Row>
            <Row name={t('mqtt.signIn')} note={t('mqtt.signInNote')}>
              <div className="cx-sx-inline">
                <input
                  className="cx-sx-input"
                  aria-label={t('mqtt.username')}
                  placeholder={t('mqtt.usernamePlaceholder')}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={draft.username}
                  onChange={(event) => set({ username: event.target.value })}
                />
                <input
                  className="cx-sx-input"
                  type="password"
                  aria-label={t('mqtt.password')}
                  placeholder={t(status.hasPassword ? 'mqtt.passwordSaved' : 'mqtt.passwordPlaceholder')}
                  autoComplete="new-password"
                  value={draft.password}
                  onChange={(event) => set({ password: event.target.value })}
                />
              </div>
            </Row>
            <Row name={t('mqtt.topic')} note={t('mqtt.topicNote')}>
              <input
                className="cx-sx-input"
                aria-label={t('mqtt.topic')}
                placeholder="sonn"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                value={draft.topicPrefix}
                onChange={(event) => set({ topicPrefix: event.target.value })}
              />
            </Row>
          </Group>
          <div className="cx-sx-ask">
            <p className="cx-set-say">{t(changedForm ? 'mqtt.notSaved' : 'mqtt.nothingChanged')}</p>
            <Btn go onClick={() => void save()} busy={busy === 'broker'} disabled={!changedForm || busy !== null}>
              {t('mqtt.save')}
            </Btn>
          </div>
          <p className="cx-sx-lead cx-mqtt-note">
            {t.rich('mqtt.note', {
              topic: <code>{`${status.topicPrefix || 'sonn'}/zones/<${t('mqtt.roomNumber')}>`}</code>,
              volume: <code>/set/volume</code>,
              state: <code>/set/state</code>,
            })}
          </p>
        </>
      )}
    </SettingsPanel>
  );
}
