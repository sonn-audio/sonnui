/**
 * What a room's setup reads from its configuration, and how a choice becomes configuration again.
 *
 * The rules are the admin UI's, kept as they were there: which output a found speaker becomes per
 * protocol, which controller an output brings or drops, and which Sonn Client plays a room.
 */
import type { FoundSpeaker, RoomConfig, RoomOutput, SonnDevice } from '@/api/client';
import { t } from '@/i18n';

/** The port of a BluOS player's API, unless the player announces another. */
const BLUOS_DEFAULT_PORT = 11000;
/** The UPnP port of a Sonos player, unless it announces another. */
const SONOS_DEFAULT_PORT = 1400;

/** The install line for a Sonn Client on a Raspberry Pi. */
export const SONN_CLIENT_INSTALL = 'curl -fsSL https://raw.githubusercontent.com/sonn-audio/sonn-client/main/install.sh | sudo bash';

/** What the room plays through: its output, or the first of the list older configurations kept. */
export function outputOf(room: RoomConfig): RoomOutput | null {
  return room.output ?? room.transports?.[0] ?? null;
}

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

/** Where the speaker is reached, when it is reached at an address. */
export function hostOf(output: RoomOutput | null): string | null {
  if (!output) return null;
  const direct = text(output, 'host') || text(output, 'ip') || text(output, 'address');
  if (direct) return direct;
  const control = text(output, 'controlUrl');
  if (!control) return null;
  try {
    return new URL(control).hostname || null;
  } catch {
    return null;
  }
}

/** The Sonn Client a client id plays on. */
export function deviceOfPlayer(devices: SonnDevice[], clientId: string | undefined): SonnDevice | undefined {
  const id = clientId?.trim();
  if (!id) return undefined;
  return devices.find((device) => (device.config?.players ?? []).some((player) => player.clientId === id));
}

/** The room's own Sonn Client: the one that says it is this room, else the one that plays it. */
export function deviceOfRoom(devices: SonnDevice[], room: RoomConfig): SonnDevice | undefined {
  return devices.find((device) => device.config?.zoneId === room.id) ?? deviceOfPlayer(devices, sendspinClientOf(outputOf(room)));
}

/** What to call a Sonn Client: the name someone gave it, else what it registered as. */
export function deviceLabel(device: SonnDevice): string {
  return device.config?.name?.trim() || device.registration?.hostname?.trim() || device.config?.hostname?.trim() || device.deviceId;
}

/** The rooms that play through a Sonn Client, other than this one. */
export function roomsOfDevice(device: SonnDevice, rooms: RoomConfig[], except: number): RoomConfig[] {
  const players = new Set((device.config?.players ?? []).filter((player) => player.enabled !== false).map((player) => player.clientId));
  return rooms.filter((room) => {
    if (room.id === except) return false;
    const output = outputOf(room);
    return output?.id === 'sendspin' && players.has(text(output, 'clientId'));
  });
}

/** The client id a room's Sendspin output plays to. */
export function sendspinClientOf(output: RoomOutput | null): string {
  return output?.id === 'sendspin' ? text(output, 'clientId') : '';
}

/** A Sendspin output's satellites, as they are kept. */
export function satellitesOf(output: RoomOutput | null): { clientId: string; latencyMs?: number }[] {
  const raw = output?.satellites;
  const out: { clientId: string; latencyMs?: number }[] = [];
  const seen = new Set<string>();
  const push = (clientId: unknown, latencyMs?: unknown): void => {
    const id = typeof clientId === 'string' ? clientId.trim() : '';
    if (!id || seen.has(id)) return;
    seen.add(id);
    const lat = typeof latencyMs === 'number' ? latencyMs : Number(latencyMs);
    out.push(Number.isFinite(lat) ? { clientId: id, latencyMs: lat } : { clientId: id });
  };
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'string') push(entry);
      else if (entry && typeof entry === 'object') push((entry as { clientId?: unknown }).clientId, (entry as { latencyMs?: unknown }).latencyMs);
    }
  } else if (typeof raw === 'string') {
    for (const part of raw.split(',')) push(part);
  }
  return out;
}

/** What a speaker is called on screen: the name it was saved with, its id, or its address. */
export function outputName(output: RoomOutput, devices: SonnDevice[]): string {
  const said = ['name', 'deviceName', 'playerName'].map((key) => text(output, key)).find(Boolean);
  // An AirPlay speaker announces itself as `<MAC>@<name>`: twelve hex digits nobody recognises first.
  if (said) return said.replace(/^[0-9A-F]{12}@/i, '');
  if (output.id === 'sendspin') {
    const device = deviceOfPlayer(devices, text(output, 'clientId'));
    if (device) return deviceLabel(device);
  }
  return text(output, 'playerId') || text(output, 'clientIds') || hostOf(output) || output.id;
}

/** The words under a protocol, as the rows say it. */
export const PROTOCOL_WORDS: Record<string, string> = {
  sendspin: 'Sendspin',
  sonos: 'Sonos',
  bluos: 'BluOS',
  squeezelite: 'Squeezelite',
  snapcast: 'Snapcast',
  airplay: 'AirPlay',
  googleCast: 'Cast',
  dlna: 'DLNA',
  beolink: 'BeoLink',
  musicassistant: 'Music Assistant',
};

/** The protocols that play over Cast, and the one they carry. */
const OVER_CAST: Record<string, string> = { 'snapcast-cast': 'snapcast', 'sendspin-cast': 'sendspin' };

export function protocolWord(id: string): string {
  const carried = OVER_CAST[id];
  if (carried) return t('room.overCast', { protocol: PROTOCOL_WORDS[carried] ?? carried });
  return PROTOCOL_WORDS[id] ?? id;
}

/**
 * A found speaker's way as the room's output, per protocol, keeping what was chosen for the speaker
 * before where it still means something: a DLNA quality, an AirPlay buffer, Sendspin's satellites.
 */
export function outputFromWay(way: FoundSpeaker['ways'][number], before: RoomOutput | null): RoomOutput {
  const device = way.device;
  const said = (key: string): string => text(device, key);
  const kept = (key: string): Record<string, unknown> => (before && before[key] !== undefined && before[key] !== '' ? { [key]: before[key] } : {});
  switch (way.protocol) {
    case 'sendspin': {
      const satellites = before?.id === 'sendspin' ? satellitesOf(before).filter((s) => s.clientId !== said('clientId')) : [];
      return { id: 'sendspin', clientId: said('clientId'), ...(satellites.length ? { satellites } : {}) };
    }
    case 'squeezelite': {
      const host = said('address') || said('host');
      return { id: 'squeezelite', playerId: said('playerId'), playerName: said('name'), ...(host ? { host, address: host } : {}) };
    }
    case 'snapcast':
      return { id: 'snapcast', clientIds: said('clientId') };
    case 'airplay': {
      const txt = (device.txt ?? {}) as Record<string, unknown>;
      return {
        id: 'airplay',
        host: said('address') || said('host'),
        ...(typeof device.port === 'number' ? { port: device.port } : {}),
        name: said('name'),
        ...(typeof txt.et === 'string' ? { et: txt.et } : {}),
        ...(typeof txt.md === 'string' ? { md: txt.md } : {}),
        ...(before?.id === 'airplay' ? kept('bufferMs') : {}),
      };
    }
    case 'googleCast':
      return { id: 'googleCast', host: said('address') || said('host'), name: said('name') };
    case 'dlna':
      return {
        id: 'dlna',
        host: said('host'),
        deviceName: said('name'),
        ...(said('controlUrl') ? { controlUrl: said('controlUrl') } : {}),
        ...(before?.id === 'dlna' ? { ...kept('streamFormat'), ...kept('hiRes') } : {}),
      };
    case 'sonos': {
      const port = Number(device.port);
      return {
        id: 'sonos',
        host: said('host'),
        ...(port && port !== SONOS_DEFAULT_PORT ? { port: String(port) } : {}),
        ...(said('name') || said('roomName') ? { deviceName: said('name') || said('roomName') } : {}),
        ...(said('householdId') ? { householdId: said('householdId') } : {}),
      };
    }
    case 'bluos': {
      const port = Number(device.port);
      return { id: 'bluos', host: said('host'), ...(port && port !== BLUOS_DEFAULT_PORT ? { port: String(port) } : {}) };
    }
    case 'beolink':
      return { id: 'beolink', jid: said('jid'), host: said('host'), name: said('name') };
  }
}

/**
 * Who keeps the room's state once its output changed: a BluOS output brings its own, and leaving it
 * drops it; so does a BeoLink one, though a product played to over AirPlay may keep that controller;
 * a Sonos speaker brings Sonos; an output without an address can only be kept here.
 */
export function controllerFor(output: RoomOutput | null, room: RoomConfig): string {
  const left = outputOf(room)?.id?.toLowerCase();
  const current = left === 'beolink' ? 'internal' : (room.state?.controller ?? 'internal');
  const id = (output?.id ?? '').toLowerCase();
  if (id === 'bluos') return 'bluos';
  if (id === 'beolink') return 'beolink';
  if (current === 'bluos') return 'internal';
  if (!hostOf(output)) return current === 'musicassistant' && id === 'musicassistant' ? current : 'internal';
  if (id === 'sonos') return 'sonos';
  if (current === 'sonos') return 'internal';
  return current;
}

/** Why a controller cannot keep this room now, or undefined when it can. */
export function controllerRefused(controller: string, output: RoomOutput | null): string | undefined {
  const id = output?.id ?? '';
  if (id === 'bluos' && controller !== 'bluos') return t('room.refused.bluos');
  if (id === 'beolink' && controller !== 'beolink') return t('room.refused.beolink');
  if (id === 'beolink') return undefined;
  if ((controller === 'beolink' || controller === 'sonos') && !hostOf(output)) return t('room.refused.address');
  if (controller === 'musicassistant' && id !== 'musicassistant') return t('room.refused.musicAssistant');
  if (controller === 'bluos' && id !== 'bluos') return t('room.refused.bluosSpeaker');
  return undefined;
}

/** A format in a few characters: `flac 44.1/16`. */
export function formatWords(format: { codec?: string; sampleRate?: number; bitDepth?: number | null } | null | undefined): string {
  if (!format) return '';
  const rate = format.sampleRate ? `${Number((format.sampleRate / 1000).toFixed(1))}` : '';
  const depth = format.bitDepth ? `/${format.bitDepth}` : '';
  return [format.codec?.toLowerCase(), rate ? `${rate}${depth}` : ''].filter(Boolean).join(' ');
}
