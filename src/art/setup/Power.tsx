/**
 * The room's power, as a page of its setup: how its amplifier is switched on when it plays and off
 * after, on its own or shared with other rooms in a power group.
 *
 * What is typed here is kept as a draft and saved with one press, as the admin UI did: a switch that
 * is half filled in (a URL to switch on, none yet to switch off) should not be put to work.
 */
import { useEffect, useState } from 'react';
import type { PowerGroup, PowerManager, RoomConfig, RoomsConfig } from '@/api/client';
import { useApi } from '@/state/ServerContext';
import { Act, Acts, ChoiceRow, Field, Lbl, PageHead, Said, useChange, numberOf, type Option } from '@/art/setup/parts';
import type { SetupProps } from '@/art/setup/RoomSetup';

type Method = 'none' | 'gpio' | 'url' | 'udp' | 'crelay';

const METHODS: Option<Method>[] = [
  { value: 'none', label: 'none' },
  { value: 'gpio', label: 'GPIO' },
  { value: 'url', label: 'HTTP' },
  { value: 'udp', label: 'UDP' },
  { value: 'crelay', label: 'CRelay' },
];

/** The standby the server keeps when none is set. */
const STANDBY_MS = 300_000;

function methodOf(power: PowerManager | null | undefined): Method {
  if (power?.gpio?.enabled) return 'gpio';
  if (power?.url?.enabled) return 'url';
  if (power?.udp?.enabled) return 'udp';
  if (power?.crelay?.enabled) return 'crelay';
  return 'none';
}

function methodWords(power: PowerManager | null | undefined): string {
  const method = methodOf(power);
  if (method === 'gpio') return `GPIO ${power?.gpio?.pin ?? ''}`.trim();
  if (method === 'url') return 'HTTP';
  if (method === 'udp') return `UDP ${power?.udp?.host ?? ''}`.trim();
  if (method === 'crelay') return `CRelay ${power?.crelay?.relay ?? ''}`.trim();
  return '';
}

function minutes(ms: number | undefined): string {
  const value = (ms ?? STANDBY_MS) / 60_000;
  return `${Number(value.toFixed(1))} min`;
}

/** The row's words in the overview: the group, or the switch, and when it goes off. */
export function powerSummary(room: RoomConfig, config: RoomsConfig): string {
  const power = room.powerManager;
  if (!power) return 'none';
  const group = power.powerGroupId ? config.groups?.powerGroups?.find((entry) => entry.id === power.powerGroupId) : undefined;
  if (group) return `group ${group.name || group.id}`;
  const method = methodWords(power);
  if (!method) return 'none';
  return `${method} · off after ${minutes(power.offDelayMs)}`;
}

export function PowerPage(props: SetupProps & { back: () => void }) {
  const { room, config, save, reload, back } = props;
  const api = useApi();
  const { busy, said, run } = useChange();
  const groups = config.groups?.powerGroups ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const power = room.powerManager ?? null;
  const groupId = power?.powerGroupId ?? '';

  const saveGroups = (next: PowerGroup[]): Promise<boolean> =>
    run('groups', async () => {
      await api.savePowerGroups(next);
      await reload();
    });

  const pickGroup = (id: string): Promise<boolean> =>
    run('group', () => save({ powerManager: id ? { ...(power ?? {}), powerGroupId: id } : power ? stripGroup(power) : null }));

  const newGroup = async (): Promise<void> => {
    const id = freeGroupId(groups);
    const group: PowerGroup = { id, name: `Power group ${groups.length + 1}`, powerManager: { offDelayEnabled: true, offDelayMs: STANDBY_MS } };
    if (await saveGroups([...groups, group])) {
      await pickGroup(id);
      setEditing(id);
    }
  };

  const group = groups.find((entry) => entry.id === groupId);
  return (
    <div className="cx-set">
      <PageHead title="Power" back={back} lead={`How the amplifier of ${room.name} is switched: on when it plays, off a while after. Rooms that share an amplifier share a power group.`} />

      <Lbl>Shared</Lbl>
      <ChoiceRow
        name="Power group"
        value={groupId}
        busy={busy === 'group'}
        lead="A group switches once for all its rooms: on when one plays, off when all have stopped."
        options={[{ value: '', label: 'none, its own' }, ...groups.map((entry) => ({ value: entry.id, label: entry.name || entry.id }))]}
        onPick={(id) => void pickGroup(id)}
      />
      <div className="cx-set-more">
        <Act onClick={() => void newGroup()} busy={busy === 'groups'}>
          A new group
        </Act>
        {group && (
          <Act onClick={() => setEditing(editing === group.id ? null : group.id)} expanded={editing === group.id}>
            {editing === group.id ? 'Close the group' : `The group's switch`}
          </Act>
        )}
      </div>
      {group && editing === group.id && (
        <GroupEditor
          group={group}
          busy={busy === 'groups'}
          onSave={(next) => void saveGroups(groups.map((entry) => (entry.id === next.id ? next : entry)))}
          onRemove={() =>
            void (async () => {
              if (await saveGroups(groups.filter((entry) => entry.id !== group.id))) {
                setEditing(null);
                await pickGroup('');
              }
            })()
          }
        />
      )}
      <Said text={said && ['group', 'groups'].includes(said.what) ? said.text : null} />

      {!group && (
        <>
          <Lbl>This room</Lbl>
          <PowerEditor power={power} busy={busy === 'room'} onSave={(next) => void run('room', () => save({ powerManager: next }))} />
          <Said text={said?.what === 'room' ? said.text : null} />
        </>
      )}
    </div>
  );
}

function stripGroup(power: PowerManager): PowerManager | null {
  const { powerGroupId: _gone, ...rest } = power;
  return methodOf(rest) === 'none' ? null : rest;
}

function freeGroupId(groups: PowerGroup[]): string {
  const used = new Set(groups.map((group) => group.id));
  for (let index = groups.length + 1; index < 1000; index += 1) {
    if (!used.has(`power-group-${index}`)) return `power-group-${index}`;
  }
  return `power-group-${Date.now()}`;
}

function GroupEditor({ group, busy, onSave, onRemove }: { group: PowerGroup; busy: boolean; onSave: (group: PowerGroup) => void; onRemove: () => void }) {
  const [name, setName] = useState(group.name ?? '');
  const [asking, setAsking] = useState(false);
  return (
    <div className="cx-set-under">
      <Field name="Name" value={name} placeholder={group.id} wide onSave={(next) => setName(next)} />
      <PowerEditor
        power={group.powerManager ?? null}
        busy={busy}
        group
        onSave={(power) => onSave({ ...group, ...(name.trim() ? { name: name.trim() } : {}), powerManager: power })}
      />
      <div className="cx-set-more">
        {asking ? (
          <Acts>
            <span className="cx-set-ask">Remove the group? Its rooms keep no switch.</span>
            <Act onClick={onRemove} busy={busy}>
              Remove
            </Act>
            <Act onClick={() => setAsking(false)}>keep it</Act>
          </Acts>
        ) : (
          <Act onClick={() => setAsking(true)}>remove the group</Act>
        )}
      </div>
    </div>
  );
}

/**
 * One switch, for a room or for a group: the way it is switched and that way's own fields, how long
 * the speaker is given to wake, and when it goes off again.
 */
function PowerEditor({ power, busy, group, onSave }: { power: PowerManager | null; busy: boolean; group?: boolean; onSave: (power: PowerManager | null) => void }) {
  const [draft, setDraft] = useState<PowerManager>(() => power ?? {});
  const [method, setMethod] = useState<Method>(() => methodOf(power));
  useEffect(() => {
    setDraft(power ?? {});
    setMethod(methodOf(power));
  }, [power]);
  const changed = JSON.stringify(normalised(draft, method)) !== JSON.stringify(power ? normalised(power, methodOf(power)) : null);
  const part = <K extends 'gpio' | 'url' | 'udp' | 'crelay'>(key: K): NonNullable<PowerManager[K]> => (draft[key] ?? {}) as NonNullable<PowerManager[K]>;
  const setPart = <K extends 'gpio' | 'url' | 'udp' | 'crelay'>(key: K, change: Partial<NonNullable<PowerManager[K]>>): void =>
    setDraft((now) => ({ ...now, [key]: { ...(now[key] ?? {}), ...change } }));
  const stays = (draft.activeModes ?? ['play']).includes('pause');

  return (
    <>
      <ChoiceRow name="Switched by" value={method} options={METHODS} onPick={(next) => setMethod(next)} />
      {method === 'gpio' && (
        <>
          <Field name="Line" note="the GPIO line on the chip" type="number" value={String(part('gpio').pin ?? '')} placeholder="17" onSave={(value) => setPart('gpio', { pin: numberOf(value) })} />
          <ChoiceRow
            name="On is"
            value={part('gpio').activeHigh === false ? 'low' : 'high'}
            options={[
              { value: 'high', label: 'high (1)' },
              { value: 'low', label: 'low (0)' },
            ]}
            onPick={(value) => setPart('gpio', { activeHigh: value === 'high' })}
          />
          <Field name="Chip" value={part('gpio').chip ?? ''} placeholder="gpiochip0" onSave={(value) => setPart('gpio', { chip: value || undefined })} />
        </>
      )}
      {method === 'url' && (
        <>
          <Field name="On" note="the address called to switch on" value={part('url').onUrl ?? ''} placeholder="http://relay/on" wide onSave={(value) => setPart('url', { onUrl: value || undefined })} />
          <ChoiceRow name="On, as" value={part('url').onMethod ?? 'GET'} options={HTTP} onPick={(value) => setPart('url', { onMethod: value })} />
          {part('url').onMethod && part('url').onMethod !== 'GET' && (
            <Field name="On, with" note="JSON" value={bodyText(part('url').onBody)} wide onSave={(value) => setPart('url', { onBody: bodyOf(value) })} />
          )}
          <Field name="Off" note="the address called to switch off" value={part('url').offUrl ?? ''} placeholder="http://relay/off" wide onSave={(value) => setPart('url', { offUrl: value || undefined })} />
          <ChoiceRow name="Off, as" value={part('url').offMethod ?? 'GET'} options={HTTP} onPick={(value) => setPart('url', { offMethod: value })} />
          {part('url').offMethod && part('url').offMethod !== 'GET' && (
            <Field name="Off, with" note="JSON" value={bodyText(part('url').offBody)} wide onSave={(value) => setPart('url', { offBody: bodyOf(value) })} />
          )}
        </>
      )}
      {method === 'udp' && (
        <>
          <Field name="Host" value={part('udp').host ?? ''} placeholder="192.168.1.50" onSave={(value) => setPart('udp', { host: value || undefined })} />
          <Field name="Port" type="number" value={String(part('udp').port ?? '')} onSave={(value) => setPart('udp', { port: numberOf(value) })} />
          <Field name="On" note="the message" value={part('udp').onPayload ?? ''} wide onSave={(value) => setPart('udp', { onPayload: value || undefined })} />
          <Field name="Off" note="the message" value={part('udp').offPayload ?? ''} wide onSave={(value) => setPart('udp', { offPayload: value || undefined })} />
        </>
      )}
      {method === 'crelay' && (
        <>
          <Field name="Card" note="its serial, empty for the first found" value={part('crelay').serial ?? ''} onSave={(value) => setPart('crelay', { serial: value || undefined })} />
          <Field name="Relay" value={part('crelay').relay ?? ''} placeholder="1" onSave={(value) => setPart('crelay', { relay: value || undefined })} />
        </>
      )}
      {method !== 'none' && (
        <>
          <Field
            name="Wake-up"
            note="ms the speaker is given before the music starts"
            type="number"
            value={String(draft.playbackPreDelayMs ?? '')}
            placeholder="0"
            onSave={(value) => setDraft((now) => ({ ...now, playbackPreDelayMs: numberOf(value) }))}
          />
          <Field
            name="Standby"
            note="ms after the music stops"
            type="number"
            value={String(draft.offDelayMs ?? '')}
            placeholder={String(STANDBY_MS)}
            onSave={(value) => setDraft((now) => ({ ...now, offDelayEnabled: true, offDelayMs: numberOf(value) }))}
          />
          {!group && (
            <ChoiceRow
              name="While paused"
              value={stays ? 'on' : 'off'}
              options={[
                { value: 'off', label: 'switch off' },
                { value: 'on', label: 'stay on' },
              ]}
              onPick={(value) => setDraft((now) => ({ ...now, activeModes: value === 'on' ? ['play', 'pause'] : ['play'] }))}
            />
          )}
        </>
      )}
      <div className="cx-set-more">
        <button type="button" className="cx-sx-btn" data-go disabled={!changed || busy} onClick={() => onSave(normalised(draft, method))}>
          {busy ? 'Saving' : 'Save'}
        </button>
      </div>
    </>
  );
}

const HTTP: Option<string>[] = [
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
];

function bodyText(body: unknown): string {
  if (body === undefined || body === null) return '';
  return typeof body === 'string' ? body : JSON.stringify(body);
}

function bodyOf(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/** The switch as it is saved: the chosen way on, the others gone; nothing at all when there is none. */
function normalised(power: PowerManager, method: Method): PowerManager | null {
  if (method === 'none') return power.powerGroupId ? { powerGroupId: power.powerGroupId } : null;
  const { gpio, url, udp, crelay, ...rest } = power;
  const parts = { gpio, url, udp, crelay };
  return {
    ...rest,
    gpio: null,
    url: null,
    udp: null,
    crelay: null,
    [method]: { ...(parts[method] ?? {}), enabled: true, ...(method === 'gpio' ? { driver: 'gpioset' } : {}) },
  };
}
