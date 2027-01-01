/**
 * The art player's derived model: one room, as the stage needs it.
 *
 * The technical player reads `ApiZoneState` directly, field by field, because being able to see the
 * wire shape *is* the point over there. The art player wants the opposite — one flat object with
 * everything already decided (is it live, what is the source called, how far through are we, who is
 * playing along) so a component can be markup and nothing else. Every derivation that would
 * otherwise be repeated in the desktop stage, the mobile stage, the mini bar and the room chips
 * happens once here.
 *
 * Two rules from the contract shape all of it:
 *
 *  - **A group is the music.** No room leads it; transport on any of its rooms acts on all of them.
 *    Playback — the record, its position, the queue — is read from one room of it (see `musicOf`);
 *    volume and the room's own name come from the zone you selected.
 *  - **`source.seekable` decides whether there is a timeline** — not `duration === 0` — and
 *    an input never has one: what it counts is a guess at a machine we do not hold. A live stream is not a zero-length track, and reading it off the duration makes every station look
 *    like a broken file.
 */
import { useMemo } from 'react';
import { t as translate, useT } from '@/i18n';
import { useLiveProgress } from '@/state/useLiveProgress';
import { formatTime } from '@/lib/format';
import type { ApiGroup, ApiZoneState } from '@/api/types';
import { outsideLine, viaLine } from '@/art/outside';

export type Cur = {
  /** The room the UI is pointed at — its name, its volume. */
  zone: ApiZoneState | null;
  /** The room the music is read from: see `musicOf`. The zone itself when it plays alone. */
  music: ApiZoneState | null;
  name: string;
  hasTrack: boolean;
  isPlaying: boolean;
  /** Radio, a line-in, anything the server says cannot be seeked. */
  isLive: boolean;
  /** Live because it comes in on a line, which nobody needs to be told. */
  isLineIn: boolean;
  /**
   * Which of the transport's controls do something here, as the server says (`zone.transport`).
   * All of them when it does not say.
   */
  can: { skip: boolean; shuffle: boolean; repeat: boolean };
  /** Where the sound comes from when the speaker plays a source of its own, else null. See `outside.ts`. */
  outside: string | null;
  /** What the words say of where it comes from: `outside`, or the line-in a recognized song plays on. */
  via: string | null;
  /** The station a song is on. Null while the station itself is what is shown. */
  station: { name: string; logoUrl: string | null } | null;
  /** Whether to draw a timeline at all. */
  showBar: boolean;
  /** Whether that timeline can be moved. A CD changer says where it is and takes no other place. */
  seekable: boolean;
  /** The sleeve of a disc that is known before it plays. See `useDiscAhead`. */
  ahead: string | undefined;
  title: string;
  artist: string;
  album: string;
  /** The provenance line: a station, a service, an input. Uppercased for the mono chip. */
  source: string;
  elapsedSec: number;
  durationSec: number;
  /** `43%`, ready to drop into a `width`. */
  pct: string;
  elapsed: string;
  /** `-2:04`, or empty when there is nothing to count down to. */
  remain: string;
  volume: number;
  volumePct: string;
  /** The zone's own ceiling — sliders run to this, never to 100. */
  volumeMax: number;
  grouped: boolean;
  /** How many *other* rooms are playing along. */
  groupExtra: number;
  /** Every room the music plays in, this one first. */
  rooms: string[];
  shuffle: boolean;
  repeat: boolean;
  /** Why the last attempt failed, when it did. */
  error: string | null;
  /** Motion artwork for the sleeve, when the provider has any. See `art/motionUrl`. */
  motion: string | undefined;
};

const EVERYTHING = { skip: true, shuffle: true, repeat: true };

/**
 * The room a zone's music is read from.
 *
 * Every room of a group shows the group's music, so any of them would do for what is on; the queue is
 * the one thing a server may still keep with the room the music came from. So: the group's `origin`
 * while it is still in the group, else the zone itself.
 */
export function musicOf(zone: ApiZoneState | null, zones: ApiZoneState[]): ApiZoneState | null {
  if (!zone) {
    return null;
  }
  const group = zone.group;
  const id = group && group.members.includes(group.origin) ? group.origin : zone.id;
  return zones.find((candidate) => candidate.id === id) ?? zone;
}

/** How long what plays is, in seconds; 0 when it has no end to count to, as with every input. */
export function lengthOf(music: ApiZoneState | null): number {
  return music && music.source?.kind !== 'linein' ? music.duration : 0;
}

export function useCur(zone: ApiZoneState | null, zones: ApiZoneState[]): Cur {
  const t = useT();
  const music = useMemo(() => musicOf(zone, zones), [zone, zones]);

  // Interpolated between the server's once-a-second ticks, so the timeline is smooth without the
  // client ever becoming the authority on where we are.
  const elapsedSec = useLiveProgress(music);

  return useMemo<Cur>(() => {
    const track = music?.track ?? null;
    const source = music?.source ?? null;
    const duration = lengthOf(music);
    // Clamped, because interpolation can run a fraction past the end between the last tick and the
    // track change that follows it.
    const elapsed = duration > 0 ? Math.min(elapsedSec, duration) : elapsedSec;
    const live = Boolean(source && (!source.seekable || source.kind === 'linein'));
    const members = zone?.group?.members ?? [];
    const max = zone?.volumeLimits.max ?? 100;
    const volume = Math.min(zone?.volume ?? 0, max);

    return {
      zone,
      music,
      name: zone?.name ?? '',
      hasTrack: Boolean(track),
      isPlaying: music?.state === 'playing',
      isLive: live,
      isLineIn: source?.kind === 'linein',
      outside: outsideLine(music),
      via: viaLine(music),
      station: source?.station && track && track.title !== source.station.name ? source.station : null,
      can: music?.transport ?? EVERYTHING,
      showBar: Boolean(track) && !live && duration > 0,
      seekable: !live,
      ahead: undefined,
      // A station usually has no track title until the stream's metadata arrives; the source name
      // is the honest stand-in, and it is what the room is actually playing.
      title: track?.title || source?.name || t('useCur.idleTitle'),
      artist: track?.artist ?? '',
      album: track?.album ?? '',
      /*
       * The provenance chip, or nothing at all.
       *
       * `source.kind` is deliberately *not* a fallback: it is a machine word for what the audio is
       * (`track`, `radio`, `linein`) and a chip reading "TRACK" beside a track title says nothing.
       * Several real sources arrive with an empty `name` — a radio station whose metadata has not
       * landed, the local library — and for those the honest render is no
       * chip, which is what an empty string produces here.
       */
      source: (source?.name ?? '').toUpperCase(),
      elapsedSec: elapsed,
      durationSec: duration,
      pct: duration > 0 ? `${Math.max(0, Math.min(100, (elapsed / duration) * 100))}%` : '0%',
      elapsed: formatTime(elapsed),
      remain: duration > 0 ? `-${formatTime(Math.max(0, duration - elapsed))}` : '',
      volume,
      // Percent of the room's *own* range, so a zone capped at 60 still fills its slider.
      volumePct: `${max > 0 ? (volume / max) * 100 : 0}%`,
      volumeMax: max,
      grouped: members.length > 1,
      groupExtra: Math.max(0, members.length - 1),
      rooms: zone ? [zone.name, ...zones.filter(({ id }) => id !== zone.id && members.includes(id)).map(({ name }) => name)] : [],
      motion: track?.animatedCoverUrl,
      shuffle: music?.shuffle ?? false,
      repeat: (music?.repeat ?? 'off') !== 'off',
      error: music?.error ?? zone?.error ?? null,
    };
  }, [zone, zones, music, elapsedSec, t]);
}

/**
 * A channel: one music in the house — a group, or a room playing alone — as the rooms and Home show it.
 *
 * Built from `group` rather than from a client-side notion of grouping, so what is drawn is what the
 * server thinks plays as one. `music` is the room it is read from (see `musicOf`); `members` are its
 * rooms in the house's order.
 */
export type Channel = {
  /** The group's id, or `room-<id>` for a room alone. */
  key: string;
  music: ApiZoneState;
  members: ApiZoneState[];
  group: ApiGroup | null;
  /** A short label that is still unique across the strip. */
  short: string;
  playing: boolean;
  hasTrack: boolean;
};

/** A room of the house, with the music it plays: its own, or its group's. */
export type HouseRoom = Channel & { room: ApiZoneState };

/**
 * Every room of the house, in its order. A room of a group stands there as itself, with the group's
 * music: where the house is shown, no room is left out because it plays along with another. Rooms
 * that play together stand together, at the place of the first of them.
 */
export function houseRooms(zones: ApiZoneState[]): HouseRoom[] {
  return channelsOf(zones).flatMap((channel) => channel.members.map((room) => ({ ...channel, room })));
}

/**
 * A room that has a record to show: something playing, or something paused that has a picture. A
 * line-in with no signal is a room with nothing on, whatever its transport says.
 */
export function isLit(channel: Channel): boolean {
  return channel.hasTrack && (channel.playing || Boolean(channel.music.track?.coverUrl));
}

/**
 * A turntable or a CD changer that stands still: there is only its collection. A changer that names a disc is on its
 * way to it, and that disc is there already.
 */
export function isStill({ hasTrack, isPlaying, music }: Cur): boolean {
  const { record, changer } = music?.source ?? {};
  return hasTrack && !isPlaying && !music?.track?.coverUrl && (record !== undefined || (changer !== undefined && changer.disc === null));
}

/**
 * The turntable that is on here, with the record that lies on it. Without a signal that is not known:
 * the last one was taken off, or it is the other side. Then it is `silent`, and there is only the collection.
 */
export function turntableOf(cur: Cur): (NonNullable<NonNullable<ApiZoneState['source']>['record']> & { silent: boolean }) | undefined {
  const on = cur.hasTrack ? cur.music?.source?.record : undefined;
  if (!on) {
    return undefined;
  }
  return isStill(cur) ? { id: null, track: null, silent: true } : { ...on, silent: false };
}

/** What the house is doing, as one line: "2 playing · 1 paused · 4 quiet". Empty for no rooms. */
export function houseTally(rooms: HouseRoom[]): string {
  const lit = rooms.filter(isLit);
  const playing = lit.filter((channel) => channel.playing).length;
  /* Said as the room's own line says it: a speaker that is off is off, whatever record it still has up. */
  const isOff = (entry: HouseRoom): boolean => !(isLit(entry) && entry.playing) && entry.room.powerState?.power === 'off';
  const paused = lit.filter((entry) => !entry.playing && !isOff(entry)).length;
  const off = rooms.filter(isOff).length;
  const quiet = rooms.length - playing - paused - off;
  return [
    playing > 0 ? translate('useCur.tally.playing', { count: playing }) : '',
    paused > 0 ? translate('useCur.tally.paused', { count: paused }) : '',
    quiet > 0 ? translate('useCur.tally.quiet', { count: quiet }) : '',
    off > 0 ? translate('useCur.tally.off', { count: off }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Shortens room names for the chip row, keeping them distinguishable.
 *
 * "Living room" and "Living room upstairs" both truncate to "LIVING RO…", which is worse than not
 * shortening at all — so a name only loses its tail while the result stays unique among the others.
 */
function shortName(name: string, all: string[]): string {
  const target = name.trim();
  const others = all.filter((candidate) => candidate !== target);
  for (let length = 4; length < target.length; length += 1) {
    const prefix = target.slice(0, length);
    if (!others.some((other) => other.startsWith(prefix))) {
      return prefix;
    }
  }
  return target;
}

export function channelsOf(zones: ApiZoneState[]): Channel[] {
  const seen = new Set<string>();
  const channels: Channel[] = [];

  for (const zone of zones) {
    const group = zone.group && zone.group.members.length > 1 ? zone.group : null;
    const key = group ? group.id : `room-${zone.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const members = group ? zones.filter((candidate) => group.members.includes(candidate.id)) : [zone];
    const music = musicOf(zone, zones) ?? zone;
    channels.push({
      key,
      music,
      members: members.length > 0 ? members : [zone],
      group,
      short: music.name,
      playing: music.state === 'playing',
      hasTrack: Boolean(music.track),
    });
  }

  const names = channels.map((channel) => channel.music.name.trim());
  return channels.map((channel) => ({
    ...channel,
    short: shortName(channel.music.name, names).toUpperCase(),
  }));
}
