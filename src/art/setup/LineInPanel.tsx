/**
 * Line-in, in the settings panel: the line-ins there are, each opened to change it; the inputs on
 * the Sonn Clients that are no line-in yet, each made one with a press; and a line-in of another
 * kind, added by hand.
 *
 * Opened from the head of the inputs' page (`Browse`). A line-in is a few fields that
 * only work together, so it is changed as a whole and saved with its button, as the server keeps
 * the whole list at once. What belongs to the Sonn Client's input, the sound card it records from
 * and the script that works the gear, is the box's and saved the moment it is picked.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ApiInputDetail } from '@/api/types';
import type { BeolinkSource, LineIn, RoomsConfig, SendspinSource, SonnDevice, SonnSource } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Group, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Act, ChoiceRow, Field, Row, Said, Toggle, useChange } from '@/art/setup/parts';
import { deviceLabel } from '@/art/setup/room';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** How often the recording clients are asked again while the panel is open: they come and go. */
const SOURCES_MS = 5000;

/* The Loxone app's pictures by its number, each named under `lineInPanel.icons`. */
const ICONS = ['8', '1', '0', '6', '7', '2', '3', '4', '5'] as const;

/* What can be connected, each named under `lineInPanel.types` (`other`, a plural's word there, is `otherType`), with the picture it gets of itself. */
const TYPES = { turntable: 8, 'cd-player': 1, cassette: 0, radio: 6, tv: 7, computer: 2, phone: 5, other: 0 } as const;
type Type = keyof typeof TYPES;

type Kind = NonNullable<LineIn['source']['type']>;
/* Each named under `lineInPanel.kinds`. */
const KINDS: Exclude<Kind, 'beolink'>[] = ['sendspin', 'dlna', 'ingest'];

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
  const t = useT();
  const [config, setConfig] = useState<RoomsConfig | null>(null);
  const [devices, setDevices] = useState<SonnDevice[]>([]);
  const [sources, setSources] = useState<SendspinSource[]>([]);
  const [products, setProducts] = useState<BeolinkSource[]>([]);
  const [shared, setShared] = useState(false);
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
    void api
      .beolinkSources()
      .then(setProducts)
      .catch(() => undefined);
    void api
      .beolinkShares()
      .then(setShared)
      .catch(() => undefined);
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
    if (source.type === 'dlna') return t('lineInPanel.onNetworkAs', { name: source.publishName || entry.name });
    if (source.type === 'ingest') return t('lineInPanel.streamedInLine');
    if (source.type === 'beolink') return t('lineInPanel.fromProduct', { source: source.sourceName ?? source.source ?? '', product: source.product ?? source.jid ?? '' });
    const sonn = sonnInputOf(devices, source.clientId);
    const live = sources.find((client) => client.clientId === source.clientId);
    const from = sonn ? t('lineInPanel.deviceInput', { device: deviceLabel(sonn.device) }) : (live?.name ?? source.clientId ?? t('lineInPanel.noSourceChosen'));
    const signal = t(live ? (live.sourceSignal === 'present' ? 'lineInPanel.soundComingIn' : 'lineInPanel.quiet') : 'lineInPanel.notConnected');
    return `${from} · ${signal}`;
  };

  /* The whole list goes back, with this one in its place or added, or left out. */
  const saveList = async (next: LineIn[]): Promise<void> => {
    await api.saveLineIns(next);
    await read();
  };

  const makeOne = (clientId: string, name: string): void => {
    setEditing({ entry: { id: newId(), name, type: 'turntable', iconType: TYPES.turntable, metadataEnabled: true, source: { type: 'sendspin', clientId, vad_threshold_db: -45, vad_hold_ms: 2000 } }, isNew: true });
  };

  /* A radio has its titles from the product and takes its commands; what is on a line input is recognized. */
  const makeOfProduct = ({ jid, product, source, name, type }: BeolinkSource): void => {
    const isLineIn = type === 'LINE IN';
    setEditing({
      entry: { id: newId(), name: `${product} ${name}`, type: isLineIn ? 'other' : 'radio', iconType: isLineIn ? TYPES.other : TYPES.radio, metadataEnabled: isLineIn, ...(isLineIn ? {} : { controllable: true }), source: { type: 'beolink', jid, product, source, sourceName: name, sourceType: type } },
      isNew: true,
    });
  };
  const freeOfProducts = products.filter((one) => !lineIns.some((entry) => entry.source?.type === 'beolink' && entry.source.jid === one.jid && entry.source.source === one.source));

  const share = (next: boolean): Promise<boolean> =>
    run('share', async () => {
      await api.shareOverBeolink(next);
      setShared(next);
    });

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
    <SettingsPanel open={open} onClose={onClose} label={t('lineInPanel.lineIn')} title={t('lineInPanel.lineIn')} sub={t('lineInPanel.sub')}>
      <div className="cx-sx-turn" key={editing ? editing.entry.id : 'list'}>
        {editing ? (
          <SubPage back={() => setEditing(null)} backTo={t('lineInPanel.lineIn')} title={editing.isNew ? t('lineInPanel.newLineIn') : editing.entry.name} lead={t('lineInPanel.lead')}>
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
            <Group label={t('lineInPanel.lineIns')}>
              {config === null && <Row name={t('lineInPanel.loading')} />}
              {config && lineIns.length === 0 && <Row name={t('lineInPanel.noneYet')} note={t('lineInPanel.noneYetNote')} />}
              {lineIns.map((entry) => (
                <Row key={entry.id} name={entry.name} note={describe(entry)} onOpen={() => setEditing({ entry, isNew: false })} />
              ))}
            </Group>
            {recording.length > 0 && (
              <Group label={t('lineInPanel.inputsOn')}>
                {recording.map((device) => {
                  const free = (device.config?.sources ?? []).filter((source) => !fed.has(source.clientId));
                  const none = (device.config?.sources ?? []).length === 0;
                  if (none) {
                    return (
                      <Row
                        key={device.deviceId}
                        name={deviceLabel(device)}
                        note={t('lineInPanel.noInputNote')}
                        act={
                          <Act onClick={() => void addInput(device)} busy={busy === device.deviceId}>
                            {t('lineInPanel.addInput')}
                          </Act>
                        }
                      />
                    );
                  }
                  if (free.length === 0) return <Row key={device.deviceId} name={deviceLabel(device)} note={t('lineInPanel.everyInput')} on />;
                  return free.map((source) => (
                    <Row
                      key={source.clientId}
                      name={deviceLabel(device)}
                      note={t('lineInPanel.notLineInYet', { input: source.input ? cardName({ id: source.input, ...((device.registration?.inputs ?? []).find((card) => card.id === source.input) ?? {}) }) : t('lineInPanel.anInput') })}
                      act={<Act onClick={() => makeOne(source.clientId, deviceLabel(device))}>{t('lineInPanel.makeLineIn')}</Act>}
                    />
                  ));
                })}
                <Said text={said?.text} />
              </Group>
            )}
            {freeOfProducts.length > 0 && (
              <Group label={t('lineInPanel.onProducts')}>
                {freeOfProducts.map((one) => (
                  <Row key={`${one.source}:${one.jid}`} name={one.name} note={one.product} act={<Act onClick={() => makeOfProduct(one)}>{t('lineInPanel.makeLineIn')}</Act>} />
                ))}
              </Group>
            )}
            {(products.length > 0 || shared) && (
              <Group label={t('lineInPanel.inProducts')}>
                <Row
                  name={t('lineInPanel.share')}
                  note={t(shared ? 'lineInPanel.sharedNote' : 'lineInPanel.shareNote')}
                  on={shared}
                  act={<Toggle on={shared} onChange={(next) => void share(next)} busy={busy === 'share'} title={t('lineInPanel.share')} />}
                />
              </Group>
            )}
            <Group label={t('lineInPanel.anotherKind')}>
              <Row
                name={t('lineInPanel.addLineIn')}
                note={t('lineInPanel.addLineInNote')}
                act={<Act onClick={() => setEditing({ entry: { id: newId(), name: '', type: 'other', iconType: TYPES.other, metadataEnabled: true, source: { type: sources.length ? 'sendspin' : 'dlna' } }, isNew: true })}>{t('lineInPanel.add')}</Act>}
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
  const t = useT();
  const [draft, setDraft] = useState<LineIn>(editing.entry);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const source = draft.source ?? {};
  const kind: Kind = source.type ?? 'ingest';
  const sonn = sonnInputOf(devices, source.clientId);
  const device = useChange();
  /* How its two sides differ; undefined for one that is no turntable, or a server that does not tell. */
  const [sides, setSides] = useState<ApiInputDetail['balance']>(undefined);
  const { id, type } = editing.entry;
  useEffect(() => {
    if (editing.isNew || type !== 'turntable') return undefined;
    let live = true;
    api.getInput(id).then(({ balance }) => live && setSides(balance), () => undefined);
    return () => {
      live = false;
    };
  }, [api, editing.isNew, id, type]);

  const set = (change: Partial<LineIn>): void => setDraft((now) => ({ ...now, ...change }));
  const setSource = (change: Partial<LineIn['source']>): void => setDraft((now) => ({ ...now, source: { ...now.source, ...change } }));

  const changed = editing.isNew || JSON.stringify(draft) !== JSON.stringify(editing.entry);
  const wrong = !draft.name.trim() ? t('lineInPanel.needsName') : kind === 'sendspin' && !source.clientId ? t('lineInPanel.chooseSource') : null;

  /* What counts as silence, for an input whose sound is measured. */
  const silence = (
    <>
      <Field name={t('lineInPanel.soundFrom')} type="number" note={t('lineInPanel.soundFromNote')} value={String(source.vad_threshold_db ?? (kind === 'beolink' ? -60 : -45))} onSave={(value) => setSource({ vad_threshold_db: value === '' ? undefined : Number(value) })} />
      <Field name={t('lineInPanel.silenceAfter')} type="number" note={t('lineInPanel.silenceNote')} value={String(source.vad_hold_ms ?? 2000)} onSave={(value) => setSource({ vad_hold_ms: value === '' ? undefined : Number(value) })} />
    </>
  );

  /* What is kept: the fields of its kind only, so a kind left behind leaves nothing of itself. */
  const kept = (): LineIn => {
    if (kind === 'beolink') return { ...draft, name: draft.name.trim() };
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
    const { autoPlayZoneId, controllable, discs, ...entry } = draft;
    return {
      ...entry,
      name: draft.name.trim(),
      ...(controllable ? { controllable: true, ...(discs ? { discs: true } : {}) } : {}),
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
      return { value: client.clientId, label: box ? t('lineInPanel.deviceInput', { device: deviceLabel(box.device) }) : `${client.name ?? client.clientId}${client.remote ? ` · ${client.remote}` : ''}` };
    });
    if (source.clientId && !listed.some((option) => option.value === source.clientId)) {
      const box = sonnInputOf(devices, source.clientId);
      listed.push({ value: source.clientId, label: t('lineInPanel.notConnectedNow', { name: box ? t('lineInPanel.deviceInput', { device: deviceLabel(box.device) }) : source.clientId }) });
    }
    return listed;
  }, [sources, devices, source.clientId, t]);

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
        <Field name={t('lineInPanel.name')} note={t('lineInPanel.nameNote')} value={draft.name} placeholder={t('lineInPanel.namePlaceholder')} onSave={(name) => set({ name })} />
        <ChoiceRow
          name={t('lineInPanel.type')}
          options={(Object.keys(TYPES) as Type[]).map((value) => ({ value, label: t(value === 'other' ? 'lineInPanel.otherType' : `lineInPanel.types.${value}`) }))}
          value={draft.type ?? 'other'}
          onPick={(value) => {
            const type = value as Type;
            /* The picture goes along, unless another was picked for it. */
            const own = draft.iconType === undefined || draft.iconType === TYPES[draft.type ?? 'other'];
            set({ type, ...(own ? { iconType: TYPES[type] } : {}) });
          }}
          lead={t('lineInPanel.typeLead')}
        />
        <ChoiceRow
          name={t('lineInPanel.picture')}
          options={ICONS.map((value) => ({ value, label: t(`lineInPanel.icons.${value}`) }))}
          value={String(draft.iconType ?? 0)}
          onPick={(value) => set({ iconType: Number(value) })}
          lead={t('lineInPanel.pictureLead')}
        />
        {kind === 'beolink' ? (
          <Row name={t('lineInPanel.soundComes')} note={t('lineInPanel.fromProduct', { source: source.sourceName ?? source.source ?? '', product: source.product ?? source.jid ?? '' })} />
        ) : (
          <ChoiceRow name={t('lineInPanel.soundComes')} options={KINDS.map((value) => ({ value, label: t(`lineInPanel.kinds.${value}`) }))} value={kind} onPick={(type) => setSource({ type })} />
        )}
      </Group>

      {kind === 'beolink' && !source.sourceType?.includes('RADIO') && <Group label={t('lineInPanel.whereFrom')}>{silence}</Group>}

      {kind === 'sendspin' && (
        <Group label={t('lineInPanel.whereFrom')}>
          <ChoiceRow
            name={t('lineInPanel.source')}
            options={clientOptions.length ? clientOptions : [{ value: '', label: t('lineInPanel.noneFound'), disabled: t('lineInPanel.noneConnected') }]}
            value={source.clientId ?? ''}
            onPick={(clientId) => setSource({ clientId })}
            lead={t('lineInPanel.sourceLead')}
          />
          {sonn && (
            <>
              <ChoiceRow
                name={t('lineInPanel.soundCard')}
                value={sonn.source.input ?? ''}
                busy={device.busy === 'input'}
                options={[
                  { value: '', label: t('lineInPanel.boxDefault') },
                  ...cards.map((card) => ({ value: card.id, label: cardName(card) })),
                  ...(sonn.source.input && !cards.some((card) => card.id === sonn.source.input) ? [{ value: sonn.source.input, label: t('lineInPanel.notConnectedNow', { name: sonn.source.input.replace(/^alsa:/, '') }) }] : []),
                ]}
                onPick={(input) => void saveInput({ input: input || undefined })}
                lead={t('lineInPanel.soundCardLead', { device: deviceLabel(sonn.device) })}
              />
              {(draft.controllable || sonn.source.controlHook) && (
                <Field name={t('lineInPanel.controlScript')} note={t('lineInPanel.controlNote', { device: deviceLabel(sonn.device) })} value={sonn.source.controlHook ?? ''} placeholder="/usr/local/bin/ml-cmd" wide onSave={(controlHook) => void saveInput({ controlHook: controlHook || undefined })} />
              )}
              <Said text={device.said?.text} />
            </>
          )}
          <ChoiceRow
            name={t('lineInPanel.startsIn')}
            options={[{ value: '', label: t('lineInPanel.nowhere') }, ...rooms.map((room) => ({ value: String(room.id), label: room.name }))]}
            value={draft.autoPlayZoneId ? String(draft.autoPlayZoneId) : ''}
            onPick={(value) => set({ autoPlayZoneId: value ? Number(value) : undefined })}
            lead={t('lineInPanel.startsLead')}
          />
          {silence}
        </Group>
      )}

      {kind === 'dlna' && (
        <Group label={t('lineInPanel.onNetwork')}>
          <Field name={t('lineInPanel.nameThere')} note={t('lineInPanel.nameThereNote')} value={source.publishName ?? ''} placeholder={draft.name || t('lineInPanel.namePlaceholder')} onSave={(publishName) => setSource({ publishName })} />
          <p className="cx-set-say">{t('lineInPanel.dlnaSay')}</p>
        </Group>
      )}

      {kind === 'ingest' && origin && (
        <Group label={t('lineInPanel.streamedIn')}>
          <Row name={t('lineInPanel.overWebSocket')} note={`${origin.protocol === 'https:' ? 'wss' : 'ws'}://${origin.host}/ingest/${draft.id}`} on />
          <Row name={t('lineInPanel.overTcp')} note={t('lineInPanel.tcpNote', { address: `tcp://${origin.hostname}:7080`, id: draft.id })} on />
        </Group>
      )}

      <Group label={t('lineInPanel.whatItDoes')}>
        {sides !== undefined && (
          <Row
            name={t('lineInPanel.sides')}
            note={sides ? t('lineInPanel.sidesNote', { records: sides.records }) : t('lineInPanel.sidesUnknown')}
            value={sides && (sides.difference === 0 ? t('lineInPanel.sidesEven') : t(sides.difference > 0 ? 'lineInPanel.rightLouder' : 'lineInPanel.leftLouder', { difference: Math.abs(sides.difference).toFixed(1) }))}
          />
        )}
        <Row
          name={t('lineInPanel.recognize')}
          note={t('lineInPanel.recognizeNote')}
          on={draft.metadataEnabled !== false}
          act={<Toggle on={draft.metadataEnabled !== false} onChange={(metadataEnabled) => set({ metadataEnabled })} title={t('lineInPanel.recognize')} />}
        />
        <Row
          name={t('lineInPanel.controlled')}
          note={t('lineInPanel.controlledNote')}
          on={draft.controllable === true}
          act={<Toggle on={draft.controllable === true} onChange={(controllable) => set({ controllable })} title={t('lineInPanel.controlled')} />}
        />
        {draft.controllable && kind !== 'beolink' && (
          <Row
            name={t('lineInPanel.discs')}
            note={t('lineInPanel.discsNote')}
            on={draft.discs === true}
            act={<Toggle on={draft.discs === true} onChange={(discs) => set({ discs })} title={t('lineInPanel.discs')} />}
          />
        )}
      </Group>

      <div className="cx-sx-ask">
        <p className="cx-set-say">{changed && wrong ? wrong : t(changed ? 'lineInPanel.notSaved' : 'lineInPanel.nothingChanged')}</p>
        <Btn go onClick={() => void save()} busy={busy === 'save'} disabled={!changed || Boolean(wrong) || busy !== null}>
          {t(editing.isNew ? 'lineInPanel.addLineInButton' : 'lineInPanel.save')}
        </Btn>
      </div>
      <Said text={said} />

      {!editing.isNew && (
        <Group>
          <Row
            name={t('lineInPanel.removeThis')}
            note={t(asking ? 'lineInPanel.removeAsking' : 'lineInPanel.removeNote')}
            act={
              asking ? (
                <>
                  <Act onClick={() => void remove()} busy={busy === 'remove'}>
                    {t('lineInPanel.remove')}
                  </Act>
                  <Act onClick={() => setAsking(false)}>{t('lineInPanel.keep')}</Act>
                </>
              ) : (
                <Act onClick={() => setAsking(true)}>{t('lineInPanel.remove')}</Act>
              )
            }
          />
        </Group>
      )}
    </>
  );
}
