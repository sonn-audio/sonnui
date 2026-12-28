/**
 * Line-in, in the settings panel: the line-ins there are, each opened to change it; the inputs on
 * the Sonn Clients that are no line-in yet, each made one with a press; and a line-in of another
 * kind, added by hand.
 *
 * Opened from the Line-in row of Music's sources (`SourcesSetup`). A line-in is a few fields that
 * only work together, so it is changed as a whole and saved with its button, as the server keeps
 * the whole list at once. What belongs to the Sonn Client's input, the sound card it records from
 * and the script that works the gear, is the box's and saved the moment it is picked.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LineIn, RoomsConfig, SendspinSource, SonnDevice, SonnSource } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Group, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Act, ChoiceRow, Field, Row, Said, Toggle, useChange } from '@/art/setup/parts';
import { deviceLabel } from '@/art/setup/room';
import { useApi } from '@/state/ServerContext';

/** How often the recording clients are asked again while the panel is open: they come and go. */
const SOURCES_MS = 5000;

const ICONS = [
  { value: '8', label: 'Turntable' },
  { value: '1', label: 'CD player' },
  { value: '0', label: 'Line in' },
  { value: '6', label: 'Radio' },
  { value: '7', label: 'Screen' },
  { value: '2', label: 'Computer' },
  { value: '3', label: 'iMac' },
  { value: '4', label: 'iPod' },
  { value: '5', label: 'Phone' },
];

type Kind = NonNullable<LineIn['source']['type']>;
const KINDS: Array<{ value: Kind; label: string }> = [
  { value: 'sendspin', label: 'A Sonn Client or Sendspin source' },
  { value: 'dlna', label: 'Cast to it over DLNA' },
  { value: 'ingest', label: 'Streamed in, for testing' },
];

/** A line-in being made or changed, with whether it is new. */
type Editing = { entry: LineIn; isNew: boolean };

function newId(): string {
  return `linein-${Math.random().toString(36).slice(2, 10)}`;
}

/** The Sonn Client an input belongs to, and the input itself. */
function sonnInputOf(devices: SonnDevice[], clientId: string | undefined): { device: SonnDevice; source: SonnSource } | null {
  if (!clientId) return null;
  for (const device of devices) {
    const source = device.config?.sources?.find((entry) => entry.clientId === clientId);
    if (source) return { device, source };
  }
  return null;
}

/** A new input's id on a box: `<device>-in`, numbered when it has one already. */
function nextSourceId(device: SonnDevice): string {
  const used = new Set([...(device.config?.players ?? []).map((player) => player.clientId), ...(device.config?.sources ?? []).map((source) => source.clientId)]);
  const base = `${device.deviceId}-in`;
  if (!used.has(base)) return base;
  for (let index = 2; index < 100; index += 1) if (!used.has(`${base}-${index}`)) return `${base}-${index}`;
  return `${base}-${Date.now()}`;
}

function cardName(card: { id: string; name?: string }): string {
  return card.name?.split(',').pop()?.trim() || card.id.replace(/^alsa:/, '');
}

export function LineInPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi();
  const [config, setConfig] = useState<RoomsConfig | null>(null);
  const [devices, setDevices] = useState<SonnDevice[]>([]);
  const [sources, setSources] = useState<SendspinSource[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const { busy, said, run } = useChange();

  const read = useCallback(async (): Promise<void> => {
    const [nextConfig, nextDevices, nextSources] = await Promise.all([api.roomsConfig().catch(() => null), api.sonnClients().catch(() => null), api.sendspinSources().catch(() => null)]);
    if (nextConfig) setConfig(nextConfig);
    if (nextDevices) setDevices(nextDevices);
    if (nextSources) setSources(nextSources);
  }, [api]);
  useEffect(() => {
    if (!open) return undefined;
    setEditing(null);
    void read();
    const every = window.setInterval(() => {
      void api
        .sendspinSources()
        .then(setSources)
        .catch(() => undefined);
    }, SOURCES_MS);
    return () => window.clearInterval(every);
  }, [open, read, api]);

  const lineIns = config?.inputs?.lineIn?.inputs ?? [];
  const fed = new Set(lineIns.map((entry) => entry.source?.clientId).filter(Boolean));

  const describe = (entry: LineIn): string => {
    const source = entry.source ?? {};
    if (source.type === 'dlna') return `on the network as ${source.publishName || entry.name}`;
    if (source.type === 'ingest') return 'streamed in';
    const sonn = sonnInputOf(devices, source.clientId);
    const live = sources.find((client) => client.clientId === source.clientId);
    const from = sonn ? `${deviceLabel(sonn.device)}'s input` : (live?.name ?? source.clientId ?? 'no source chosen');
    const signal = live ? (live.sourceSignal === 'present' ? 'sound coming in' : 'quiet') : 'not connected';
    return `${from} · ${signal}`;
  };

  /* The whole list goes back, with this one in its place or added, or left out. */
  const saveList = async (next: LineIn[]): Promise<void> => {
    await api.saveLineIns(next);
    await read();
  };

  const makeOne = (clientId: string, name: string): void => {
    setEditing({ entry: { id: newId(), name, iconType: 8, metadataEnabled: true, source: { type: 'sendspin', clientId, vad_threshold_db: -45, vad_hold_ms: 2000 } }, isNew: true });
  };

  const addInput = (device: SonnDevice): Promise<boolean> =>
    run(device.deviceId, async () => {
      const cards = device.registration?.inputs ?? [];
      const card = cards.find((entry) => entry.is_default) ?? cards.find((entry) => /^alsa:hw:/.test(entry.id)) ?? cards[0];
      const clientId = nextSourceId(device);
      await api.saveSonnClient(device.deviceId, { sources: [...(device.config?.sources ?? []), { clientId, ...(card ? { input: card.id } : {}), enabled: true, controls: ['activate', 'deactivate'] }] });
      await read();
      makeOne(clientId, deviceLabel(device));
    });

  /* The boxes that record: their inputs that are no line-in yet, or that they have none yet. */
  const recording = devices.filter((device) => device.claimed !== false && ((device.config?.sources ?? []).length > 0 || (device.registration?.inputs ?? []).length > 0));

  return (
    <SettingsPanel open={open} onClose={onClose} label="Line-in" title="Line-in" sub="a turntable or a CD player, as a source in every room">
      <div className="cx-sx-turn" key={editing ? editing.entry.id : 'list'}>
        {editing ? (
          <SubPage back={() => setEditing(null)} backTo="Line-in" title={editing.isNew ? 'A new line-in' : editing.entry.name} lead="Offered as a source in every room, and in the Loxone app.">
            <LineInForm
              editing={editing}
              rooms={config?.zones ?? []}
              devices={devices}
              sources={sources}
              reload={read}
              onSave={async (entry) => {
                await saveList(editing.isNew ? [...lineIns, entry] : lineIns.map((other) => (other.id === entry.id ? entry : other)));
                setEditing(null);
              }}
              onRemove={async () => {
                await saveList(lineIns.filter((other) => other.id !== editing.entry.id));
                setEditing(null);
              }}
            />
          </SubPage>
        ) : (
          <>
            <Group label="Line-ins">
              {config === null && <Row name="Loading" />}
              {config && lineIns.length === 0 && <Row name="None yet" note="make one from an input on a Sonn Client below, or add one of another kind" />}
              {lineIns.map((entry) => (
                <Row key={entry.id} name={entry.name} note={describe(entry)} on act={<Act onClick={() => setEditing({ entry, isNew: false })}>Change</Act>} />
              ))}
            </Group>
            {recording.length > 0 && (
              <Group label="Inputs on your Sonn Clients">
                {recording.map((device) => {
                  const free = (device.config?.sources ?? []).filter((source) => !fed.has(source.clientId));
                  const none = (device.config?.sources ?? []).length === 0;
                  if (none) {
                    return (
                      <Row
                        key={device.deviceId}
                        name={deviceLabel(device)}
                        note="its sound card records, and no input is set up yet"
                        act={
                          <Act onClick={() => void addInput(device)} busy={busy === device.deviceId}>
                            Add input
                          </Act>
                        }
                      />
                    );
                  }
                  if (free.length === 0) return <Row key={device.deviceId} name={deviceLabel(device)} note="every input on it is a line-in above" on />;
                  return free.map((source) => (
                    <Row
                      key={source.clientId}
                      name={deviceLabel(device)}
                      note={`${source.input ? cardName({ id: source.input, ...((device.registration?.inputs ?? []).find((card) => card.id === source.input) ?? {}) }) : 'an input'} · not a line-in yet`}
                      act={<Act onClick={() => makeOne(source.clientId, deviceLabel(device))}>Make it a line-in</Act>}
                    />
                  ));
                })}
                <Said text={said?.text} />
              </Group>
            )}
            <Group label="Another kind">
              <Row
                name="Add a line-in"
                note="from a Sendspin source, cast to over DLNA, or streamed in"
                act={<Act onClick={() => setEditing({ entry: { id: newId(), name: '', iconType: 0, metadataEnabled: true, source: { type: sources.length ? 'sendspin' : 'dlna' } }, isNew: true })}>Add</Act>}
              />
            </Group>
          </>
        )}
      </div>
    </SettingsPanel>
  );
}

// --- one line-in ---------------------------------------------------------------

function LineInForm({
  editing,
  rooms,
  devices,
  sources,
  reload,
  onSave,
  onRemove,
}: {
  editing: Editing;
  rooms: NonNullable<RoomsConfig['zones']>;
  devices: SonnDevice[];
  sources: SendspinSource[];
  reload: () => Promise<void>;
  onSave: (entry: LineIn) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const api = useApi();
  const [draft, setDraft] = useState<LineIn>(editing.entry);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const source = draft.source ?? {};
  const kind: Kind = source.type ?? 'ingest';
  const sonn = sonnInputOf(devices, source.clientId);
  const device = useChange();

  const set = (change: Partial<LineIn>): void => setDraft((now) => ({ ...now, ...change }));
  const setSource = (change: Partial<LineIn['source']>): void => setDraft((now) => ({ ...now, source: { ...now.source, ...change } }));

  const changed = editing.isNew || JSON.stringify(draft) !== JSON.stringify(editing.entry);
  const wrong = !draft.name.trim() ? 'A line-in needs a name.' : kind === 'sendspin' && !source.clientId ? 'Choose where its sound comes from.' : null;

  /* What is kept: the fields of its kind only, so a kind left behind leaves nothing of itself. */
  const kept = (): LineIn => {
    const { type: _type, clientId, publishName, vad_threshold_db, vad_hold_ms, ...rest } = source;
    const stale = ['sample_rate', 'channels', 'bit_depth', 'codec', 'ingest_sample_rate', 'ingest_channels', 'ingest_bit_depth', 'ingest_codec'];
    const others = Object.fromEntries(Object.entries(rest).filter(([key]) => !stale.includes(key)));
    const next: LineIn['source'] = { ...others, type: kind };
    if (kind === 'sendspin') {
      if (clientId) next.clientId = clientId;
      if (typeof vad_threshold_db === 'number') next.vad_threshold_db = vad_threshold_db;
      if (typeof vad_hold_ms === 'number') next.vad_hold_ms = vad_hold_ms;
    }
    if (kind === 'dlna' && publishName?.trim()) next.publishName = publishName.trim();
    const { autoPlayZoneId, controllable, ...entry } = draft;
    return {
      ...entry,
      name: draft.name.trim(),
      ...(controllable ? { controllable: true } : {}),
      ...(kind === 'sendspin' && autoPlayZoneId ? { autoPlayZoneId } : {}),
      source: next,
    };
  };

  const save = async (): Promise<void> => {
    if (wrong) return;
    setBusy('save');
    setSaid(null);
    try {
      await onSave(kept());
    } catch (err) {
      setSaid(refused(err));
      setBusy(null);
    }
  };
  const remove = async (): Promise<void> => {
    setBusy('remove');
    setSaid(null);
    try {
      await onRemove();
    } catch (err) {
      setSaid(refused(err));
      setBusy(null);
    }
  };

  /* The input on the box: saved on the box at once, the whole list of its inputs. */
  const saveInput = (change: Partial<SonnSource>): Promise<boolean> =>
    device.run('input', async () => {
      if (!sonn) return;
      const next = (sonn.device.config?.sources ?? []).map((entry) => (entry.clientId === sonn.source.clientId ? { ...entry, ...change } : entry));
      await api.saveSonnClient(sonn.device.deviceId, { sources: next });
      await reload();
    });

  const clientOptions = useMemo(() => {
    const listed = sources.map((client) => {
      const box = sonnInputOf(devices, client.clientId);
      return { value: client.clientId, label: box ? `${deviceLabel(box.device)}'s input` : `${client.name ?? client.clientId}${client.remote ? ` · ${client.remote}` : ''}` };
    });
    if (source.clientId && !listed.some((option) => option.value === source.clientId)) {
      const box = sonnInputOf(devices, source.clientId);
      listed.push({ value: source.clientId, label: `${box ? `${deviceLabel(box.device)}'s input` : source.clientId} (not connected now)` });
    }
    return listed;
  }, [sources, devices, source.clientId]);

  const origin = useMemo(() => {
    try {
      return new URL(api.fileUrl('/'));
    } catch {
      return null;
    }
  }, [api]);

  const cards = sonn?.device.registration?.inputs ?? [];
  return (
    <>
      <Group>
        <Field name="Name" note="as the rooms and the Loxone app show it" value={draft.name} placeholder="Turntable" onSave={(name) => set({ name })} />
        <ChoiceRow name="Picture" options={ICONS} value={String(draft.iconType ?? 0)} onPick={(value) => set({ iconType: Number(value) })} lead="Its picture in the Loxone app." />
        <ChoiceRow name="Its sound comes" options={KINDS} value={kind} onPick={(type) => setSource({ type })} />
      </Group>

      {kind === 'sendspin' && (
        <Group label="Where from">
          <ChoiceRow
            name="Source"
            options={clientOptions.length ? clientOptions : [{ value: '', label: 'none found yet', disabled: 'No Sendspin source is connected.' }]}
            value={source.clientId ?? ''}
            onPick={(clientId) => setSource({ clientId })}
            lead="A Sonn Client's input, or another client that records over Sendspin."
          />
          {sonn && (
            <>
              <ChoiceRow
                name="Sound card"
                value={sonn.source.input ?? ''}
                busy={device.busy === 'input'}
                options={[
                  { value: '', label: 'what the box uses by default' },
                  ...cards.map((card) => ({ value: card.id, label: cardName(card) })),
                  ...(sonn.source.input && !cards.some((card) => card.id === sonn.source.input) ? [{ value: sonn.source.input, label: `${sonn.source.input.replace(/^alsa:/, '')} (not connected now)` }] : []),
                ]}
                onPick={(input) => void saveInput({ input: input || undefined })}
                lead={`On ${deviceLabel(sonn.device)}, saved there at once.`}
              />
              {(draft.controllable || sonn.source.controlHook) && (
                <Field name="Control script" note={`on ${deviceLabel(sonn.device)}: what each command does to the gear`} value={sonn.source.controlHook ?? ''} placeholder="/usr/local/bin/ml-cmd" wide onSave={(controlHook) => void saveInput({ controlHook: controlHook || undefined })} />
              )}
              <Said text={device.said?.text} />
            </>
          )}
          <ChoiceRow
            name="Starts by itself in"
            options={[{ value: '', label: 'nowhere' }, ...rooms.map((room) => ({ value: String(room.id), label: room.name }))]}
            value={draft.autoPlayZoneId ? String(draft.autoPlayZoneId) : ''}
            onPick={(value) => set({ autoPlayZoneId: value ? Number(value) : undefined })}
            lead="When sound comes in, it starts playing in this room."
          />
          <Field name="Sound from" type="number" note="dB: quieter than this is silence" value={String(source.vad_threshold_db ?? -45)} onSave={(value) => setSource({ vad_threshold_db: value === '' ? undefined : Number(value) })} />
          <Field name="Silence after" type="number" note="ms of quiet before it counts as stopped" value={String(source.vad_hold_ms ?? 2000)} onSave={(value) => setSource({ vad_hold_ms: value === '' ? undefined : Number(value) })} />
        </Group>
      )}

      {kind === 'dlna' && (
        <Group label="On the network">
          <Field name="Its name there" note="what a DLNA control point lists; empty for the line-in's name" value={source.publishName ?? ''} placeholder={draft.name || 'Turntable'} onSave={(publishName) => setSource({ publishName })} />
          <p className="cx-set-say">It shows up as a DLNA renderer. Whatever is cast to it, from a WiiM with DLNA out for one, is this line-in's sound.</p>
        </Group>
      )}

      {kind === 'ingest' && origin && (
        <Group label="Streamed in">
          <Row name="Over a WebSocket" note={`${origin.protocol === 'https:' ? 'wss' : 'ws'}://${origin.host}/ingest/${draft.id}`} on />
          <Row name="Over TCP" note={`tcp://${origin.hostname}:7080 · send ${draft.id} and a newline first, then the raw audio`} on />
        </Group>
      )}

      <Group label="What it does">
        <Row
          name="Recognize what plays"
          note="for the title and artist of what is on"
          on={draft.metadataEnabled !== false}
          act={<Toggle on={draft.metadataEnabled !== false} onChange={(metadataEnabled) => set({ metadataEnabled })} title="Recognize what plays" />}
        />
        <Row
          name="Can be controlled"
          note="gear that takes commands, like a CD player on a MasterLink bus: started when picked, stopped when the room moves on"
          on={draft.controllable === true}
          act={<Toggle on={draft.controllable === true} onChange={(controllable) => set({ controllable })} title="Can be controlled" />}
        />
      </Group>

      <div className="cx-sx-ask">
        <p className="cx-set-say">{changed && wrong ? wrong : changed ? 'Not saved yet.' : 'Nothing changed.'}</p>
        <Btn go onClick={() => void save()} busy={busy === 'save'} disabled={!changed || Boolean(wrong) || busy !== null}>
          {editing.isNew ? 'Add line-in' : 'Save'}
        </Btn>
      </div>
      <Said text={said} />

      {!editing.isNew && (
        <Group>
          <Row
            name="Remove this line-in"
            note={asking ? 'The rooms stop offering it. The input on the box stays.' : 'it stops being a source'}
            act={
              asking ? (
                <>
                  <Act onClick={() => void remove()} busy={busy === 'remove'}>
                    Remove
                  </Act>
                  <Act onClick={() => setAsking(false)}>keep</Act>
                </>
              ) : (
                <Act onClick={() => setAsking(true)}>Remove</Act>
              )
            }
          />
        </Group>
      )}
    </>
  );
}
