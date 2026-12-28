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
  if (!status?.enabled) return 'for home automation';
  return status.connected ? `connected to ${status.host}` : `not connected${status.lastError ? `: ${status.lastError}` : ''}`;
}

export function MqttPanel({ open, onClose, changed }: { open: boolean; onClose: () => void; changed: (status: MqttStatus) => void }) {
  const api = useApi();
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
        ? { text: 'Off', ok: false }
        : status.connected
          ? { text: `Connected · ${status.published} update${status.published === 1 ? '' : 's'} sent`, ok: true }
          : { text: status.lastError ?? 'Not connected to the broker', ok: false };

  return (
    <SettingsPanel open={open} onClose={onClose} label="MQTT" mark={<MqttGlyph size={22} />} title="MQTT" state={state}>
      <Group>
        <Row
          name="Publish to the broker"
          note="what each room plays goes out, and commands come back"
          act={
            <Toggle
              on={status?.enabled === true}
              onChange={(enabled) => void write('on', { enabled })}
              busy={busy === 'on'}
              disabled={status === null || (busy !== null && busy !== 'on')}
              title={status?.enabled ? 'Stop publishing' : 'Start publishing'}
            />
          }
        />
        {status?.enabled && (
          <Row
            name="Send the playing time"
            note="a live counter of how far into the track each room is; a message every second per room, so off unless you need it"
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
          <Group label="The broker">
            <Row name="Address" note="and the port, when it is not the usual 1883 (8883 over TLS)">
              <div className="cx-sx-inline">
                <input
                  className="cx-sx-input"
                  aria-label="Broker address"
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
                  aria-label="Port"
                  placeholder={draft.protocol === 'mqtts' ? '8883' : '1883'}
                  value={draft.port}
                  onChange={(event) => set({ port: event.target.value })}
                />
              </div>
            </Row>
            <Row name="Connection">
              <Choose
                options={[
                  { value: 'mqtt', label: 'Plain' },
                  { value: 'mqtts', label: 'Over TLS' },
                ]}
                value={draft.protocol}
                onPick={(protocol) => set({ protocol })}
              />
            </Row>
            <Row name="Sign-in" note="leave both empty when the broker takes connections without a password">
              <div className="cx-sx-inline">
                <input
                  className="cx-sx-input"
                  aria-label="Username"
                  placeholder="username"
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
                  aria-label="Password"
                  placeholder={status.hasPassword ? 'saved; type to replace' : 'password'}
                  autoComplete="new-password"
                  value={draft.password}
                  onChange={(event) => set({ password: event.target.value })}
                />
              </div>
            </Row>
            <Row name="Topic name" note="everything is published under it; change it when another server uses it on the same broker">
              <input
                className="cx-sx-input"
                aria-label="Topic name"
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
            <p className="cx-set-say">{changedForm ? 'Not saved yet.' : 'Nothing changed.'}</p>
            <Btn go onClick={() => void save()} busy={busy === 'broker'} disabled={!changedForm || busy !== null}>
              Save
            </Btn>
          </div>
          <p className="cx-sx-lead cx-mqtt-note">
            Each room is published at <code>{status.topicPrefix || 'sonn'}/zones/&lt;room number&gt;</code>, as one message with everything and as separate values. To control a room, publish to that
            address with <code>/set/volume</code>, <code>/set/state</code> and so on. Anyone who can publish to your broker can control this server: its own accounts and permissions decide who that
            is.
          </p>
        </>
      )}
    </SettingsPanel>
  );
}
