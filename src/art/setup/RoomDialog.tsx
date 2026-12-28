/**
 * A room's setup, opened from its sleeve in configure: in the settings panel at the desk's right
 * (`SettingsPanel`), beside the rooms and not over them, so the room can be played and heard while
 * it is set up.
 *
 * Its head names the room, with the bell to hear where it plays; under it the room's setup
 * (`RoomSetup`), in its four tabs. Every change is saved as it is made.
 */
import { useRef, useState } from 'react';
import { Act } from '@/art/setup/parts';
import { useApi } from '@/state/ServerContext';
import type { ApiZoneState } from '@/api/types';
import { SettingsPanel } from '@/art/settings/Panel';
import { RoomSetup } from '@/art/setup/RoomSetup';

export function RoomDialog({ zone, onClose }: { zone: ApiZoneState | null; onClose: () => void }) {
  /* The last room asked for, kept for the way out. */
  const last = useRef(zone);
  if (zone) last.current = zone;
  const room = last.current;
  return (
    <SettingsPanel
      open={zone !== null}
      onClose={onClose}
      label={room ? `${room.name}: setup` : 'Room'}
      title={room?.name ?? ''}
      sub={room ? `Room #${room.id} · changes apply as you make them` : undefined}
      acts={room && <Bell zone={room} />}
    >
      {room && <RoomSetup key={room.id} zone={room} />}
    </SettingsPanel>
  );
}

/** The bell, in the room: to hear which speaker plays it. */
function Bell({ zone }: { zone: ApiZoneState }) {
  const api = useApi();
  const [bell, setBell] = useState<'ringing' | 'rang' | 'no' | null>(null);
  const ring = async (): Promise<void> => {
    setBell('ringing');
    try {
      await api.alert(zone.id, { kind: 'bell' });
      setBell('rang');
    } catch {
      setBell('no');
    }
    window.setTimeout(() => setBell(null), 2400);
  };
  return (
    <Act onClick={() => void ring()} busy={bell === 'ringing'}>
      {bell === 'rang' ? 'Bell sent' : bell === 'no' ? 'No bell' : 'Ring the bell'}
    </Act>
  );
}
