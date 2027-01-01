/**
 * A room where nothing plays, and what it could: what it keeps, what it played, what plays in the other rooms, and what
 * is wired in. That is of two kinds: the inputs of Sonn, which every room can play, and the local ones of the room's own
 * speaker, such as the Apple TV on a television. An admin makes an input of Sonn of a local one where its speaker shares it. What the
 * speaker has can be kept, which is also how it gets into the Loxone app.
 *
 * While music plays the page is the record and its list (`Playlist`). Without, one is choosing, and
 * these are the ways music starts in a room, under what was on last, side by side on the columns Home stands on, and every row does the same thing: a press
 * plays it here. A part with nothing in it is not there, and its column goes to the favourites; those
 * always stand, because a room that keeps nothing yet should say that it can.
 *
 * As many rows as the window is high enough for (`useRows`), so the page stays one screen. Each part's
 * head leads to all of it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError } from '@/api/client';
import type { ApiFavorite, ApiInput, ApiSpeakerInput, ApiZoneState } from '@/api/types';
import { refusal } from '@/art/Channels';
import { zoneSleeveCss } from '@/art/cover';
import { Bars, HeartGlyph, HomeGlyph } from '@/art/glyphs';
import { InputGlyph } from '@/art/Inputs';
import { outsideLine } from '@/art/outside';
import { SongName } from '@/art/SongName';
import { EarlierAside } from '@/art/useClearEarlier';
import { askInputs, useInputs } from '@/art/Unheard';
import type { Channel } from '@/art/useCur';
import { useT } from '@/i18n';
import { mainTitle } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

export type OverviewItem = { key: string; title: string; artist: string; cover: string | undefined; play: () => void };

/** The page's columns, as on Home. */
const COLUMNS = 4;

const rowsFor = (height: number): number => (height >= 1060 ? 5 : height >= 880 ? 4 : height >= 760 ? 3 : 2);

/** How many rows a part shows: what the window's height leaves under the record. */
function useRows(): number {
  const [rows, setRows] = useState(() => rowsFor(window.innerHeight));
  useEffect(() => {
    const read = (): void => setRows(rowsFor(window.innerHeight));
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  return rows;
}

/**
 * What this room can listen along with: music that plays in rooms it is not with. A speaker's own
 * source and a group of the speakers' own app stay where they are, and a browser plays alone.
 */
function audible(channels: Channel[], zone: ApiZoneState, localId: number | null): Channel[] {
  if (zone.id === localId || (zone.group && zone.group.kind !== 'sonn')) {
    return [];
  }
  return channels.filter(
    ({ playing, hasTrack, members, group, music }) =>
      playing && hasTrack && group?.kind !== 'speaker' && !outsideLine(music) && !members.some(({ id }) => id === zone.id || id === localId),
  );
}

/** What the room's own speaker has; nothing without a room. Asked when the room opens; what is wired to a television seldom changes. */
function useSpeakerInputs(zoneId: number | null): [ApiSpeakerInput[], () => void] {
  const api = useApi();
  const [found, setFound] = useState<{ zoneId: number; inputs: ApiSpeakerInput[] } | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (zoneId === null) {
      return undefined;
    }
    let live = true;
    api.getSpeakerInputs(zoneId).then((inputs) => live && setFound({ zoneId, inputs }), () => undefined);
    return () => {
      live = false;
    };
  }, [api, zoneId, asked]);
  return [found?.zoneId === zoneId ? found.inputs : [], () => setAsked((times) => times + 1)];
}

/** The local inputs of a room, and what makes one an input of Sonn, for an admin and where its speaker shares it. */
export interface LocalInputs {
  /** All the speaker has, but for those that are inputs of Sonn by now. */
  inputs: ApiSpeakerInput[];
  shareOf: (input: ApiSpeakerInput) => (() => void) | undefined;
}

export function useLocalInputs(zoneId: number | null, admin: boolean): LocalInputs {
  const api = useApi();
  const [onSpeaker, askLocal] = useSpeakerInputs(zoneId);
  const shareOf = ({ id, shareable }: ApiSpeakerInput): (() => void) | undefined =>
    admin && shareable && zoneId !== null
      ? () =>
          void api.shareLocalInput(zoneId, id).then(
            () => {
              askLocal();
              askInputs();
            },
            () => undefined,
          )
      : undefined;
  return { inputs: onSpeaker.filter(({ sharedAs }) => !sharedAs), shareOf };
}

/** The same as a list by itself, for the room's sheet: there the favourites are behind another word, so one that is kept stays and has its heart lit. */
export function LocalInputRows({ local, zone, favorites, onFavorites }: { local: LocalInputs; zone: ApiZoneState; favorites: ApiFavorite[]; onFavorites: () => void }) {
  return (
    <ol className="cx-ov-list" style={{ '--wide': 1 } as React.CSSProperties}>
      {local.inputs.map((input) => (
        <SpeakerInputRow key={input.id} input={input} zone={zone} kept={favorites.find(({ source }) => source === input.id)} onKept={onFavorites} onShare={local.shareOf(input)} />
      ))}
    </ol>
  );
}

export function RoomOverview({
  zone,
  channels,
  localId,
  kept,
  favorites,
  onFavorites,
  onKept,
  lately,
  earlier,
  onRooms,
  onInputs,
  admin,
}: {
  zone: ApiZoneState;
  channels: Channel[];
  /** This browser as a room. */
  localId: number | null;
  /** All the room keeps, in its order. */
  kept: OverviewItem[];
  /** The same as the server has it, to see what is among it. */
  favorites: ApiFavorite[];
  /** Something was kept or let go. */
  onFavorites: () => void;
  /** To the same as a list, to put in order and thin out. */
  onKept: () => void;
  lately: OverviewItem[];
  earlier: { held: boolean; clear: () => void; undo: () => void };
  onRooms: () => void;
  onInputs: () => void;
  /** Whether one may set up the server. */
  admin: boolean;
}) {
  const api = useApi();
  const t = useT();
  const fit = useRows();
  const inputs = useInputs();
  const [onSpeaker, askLocal] = useSpeakerInputs(zone.id);
  const shareOf = ({ id, shareable }: ApiSpeakerInput): (() => void) | undefined =>
    admin && shareable
      ? () =>
          void api.shareLocalInput(zone.id, id).then(
            () => {
              askLocal();
              askInputs();
            },
            () => undefined,
          )
      : undefined;
  /* One that is kept stands among the favourites and one of Sonn among those, and not here a second time. */
  const own = onSpeaker.filter(({ id, sharedAs }) => !sharedAs && !favorites.some(({ source }) => source === id));
  const others = audible(channels, zone, localId);

  /* Why this room could not listen along, until it is another room or another press. */
  const [refused, setRefused] = useState('');
  useEffect(() => setRefused(''), [zone.id]);
  const listen = async ({ music }: Channel): Promise<void> => {
    setRefused('');
    const woke = zone.powerState.power === 'off';
    try {
      if (woke) {
        await api.setPower(zone.id, 'on');
      }
      await api.join(zone.id, music.id);
    } catch (error) {
      setRefused((error instanceof ApiError && refusal(error.code)) || t('channels.didNotWork'));
      if (woke) {
        await api.setPower(zone.id, 'off').catch(() => undefined);
      }
    }
  };

  const hasEarlier = lately.length > 0 || earlier.held;
  const free = COLUMNS - [hasEarlier, others.length > 0, inputs.length > 0].filter(Boolean).length;
  /* The speaker's inputs stand nowhere else, so none is left out: beside the rest where there are columns for them, else on a line of their own. */
  const ownNeeds = Math.ceil(own.length / fit);
  const ownWide = own.length === 0 ? 0 : ownNeeds < free ? ownNeeds : COLUMNS;
  const rows = ownWide === COLUMNS ? Math.max(2, fit - Math.ceil(own.length / COLUMNS)) : fit;
  const wide = ownWide === COLUMNS ? free : free - ownWide;
  const room = rows * wide;

  return (
    <div className="cx-ov">
      <Part
        label={t('stage.foot.kept')}
        wide={wide}
        act={kept.length > 0 && <Act onPress={onKept}>{kept.length > room ? t('overview.allOf', { count: kept.length }) : t('stage.foot.edit')}</Act>}
      >
        {kept.slice(0, room).map((item) => {
          const input = onSpeaker.find(({ id }) => favorites.some((one) => String(one.id) === item.key && one.source === id));
          return <ItemRow key={item.key} item={item} input={input} onShare={input && shareOf(input)} />;
        })}
        {kept.length === 0 && <li className="cx-upnext-empty">{t('overview.keepsNothing')}</li>}
      </Part>

      {hasEarlier && (
        <Part label={t('stage.foot.earlier')} act={<EarlierAside held={earlier.held} onClear={earlier.clear} onUndo={earlier.undo} />}>
          {lately.slice(0, rows).map((item) => (
            <ItemRow key={item.key} item={item} />
          ))}
        </Part>
      )}

      {others.length > 0 && (
        <Part label={t('overview.otherRooms')} act={<Act door onPress={onRooms}>{t('stage.rooms')}</Act>}>
          {refused && (
            <li className="cx-upnext-empty" role="status">
              {refused}
            </li>
          )}
          {others.slice(0, rows).map((channel) => {
            const names = channel.members.map(({ name }) => name).join(' + ');
            return (
              <Row
                key={channel.key}
                why={names}
                title={mainTitle(channel.music.track?.title || channel.music.source?.name || '')}
                sub={channel.music.track?.artist}
                art={<span className="cx-upnext-art" style={{ backgroundImage: zoneSleeveCss(api, channel.music, 160) }} aria-hidden="true" />}
                hint={t('overview.listenAlong', { rooms: names })}
                onPress={() => void listen(channel)}
              />
            );
          })}
        </Part>
      )}

      {inputs.length > 0 && (
        <Part label={t('overview.sonnInputs')} act={<Act onPress={onInputs}>{t('stage.foot.all')}</Act>}>
          {inputs.slice(0, rows).map((input) => (
            <InputRow key={input.id} input={input} zone={zone} channels={channels} />
          ))}
        </Part>
      )}

      {own.length > 0 && (
        <Part label={t('overview.localInputs')} wide={ownWide}>
          {own.map((input) => (
            <SpeakerInputRow key={input.id} input={input} zone={zone} onKept={onFavorites} onShare={shareOf(input)} />
          ))}
        </Part>
      )}
    </div>
  );
}

/** One part: its name, the way to all of it, and its rows. */
function Part({ label, wide = 1, act, children }: { label: string; /** How many of the page's columns it has. */ wide?: number; act?: ReactNode; children: ReactNode }) {
  return (
    <section className="cx-ov-part" data-wide={wide > 1 || undefined} style={{ '--wide': wide } as React.CSSProperties}>
      <div className="cx-home-sec-head">
        <h2 className="cx-upnext-lbl mono">{label}</h2>
        {act}
      </div>
      <ol className="cx-ov-list">{children}</ol>
    </section>
  );
}

function Act({ door = false, onPress, children }: { /** It opens the rooms' panel, which a press outside its doors closes. */ door?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <button type="button" className="cx-qsec-act mono" data-rooms-door={door || undefined} onClick={onPress}>
      {children}
    </button>
  );
}

function Row({
  art,
  why,
  title,
  sub,
  hint,
  aside,
  onPress,
}: {
  art: ReactNode;
  /** Over its name: where it is. */
  why?: string;
  title: ReactNode;
  sub?: ReactNode;
  hint: string;
  /** At the end of the row, a press of its own. */
  aside?: ReactNode;
  onPress: () => void;
}) {
  return (
    <li>
      <button type="button" className="cx-upnext-item" title={hint} onClick={onPress}>
        {art}
        <span className="cx-upnext-txt">
          {why && <span className="cx-home-why mono">{why}</span>}
          <span className="cx-upnext-title">{title}</span>
          {sub && <i className="cx-upnext-artist">{sub}</i>}
        </span>
      </button>
      {aside}
    </li>
  );
}

function ItemRow({
  item,
  input,
  onShare,
}: {
  item: OverviewItem;
  /** An input of the speaker has its picture for a sleeve. */
  input?: ApiSpeakerInput | undefined;
  onShare?: (() => void) | undefined;
}) {
  const t = useT();
  return (
    <Row
      art={input ? <InputArt icon={input.icon} /> : <span className="cx-upnext-art" style={{ backgroundImage: item.cover }} aria-hidden="true" />}
      title={item.artist ? <SongName title={item.title} /> : item.title}
      sub={item.artist}
      hint={item.artist ? t('stage.playEntryBy', { title: item.title, artist: item.artist }) : t('stage.playEntry', { title: item.title })}
      aside={
        onShare && (
          <span className="cx-ov-does">
            <ShareKey name={item.title} onPress={onShare} />
          </span>
        )
      }
      onPress={item.play}
    />
  );
}

/** Makes a local input one of Sonn. */
function ShareKey({ name, onPress }: { name: string; onPress: () => void }) {
  const t = useT();
  return (
    <button type="button" className="cx-ov-keep" title={t('overview.share', { name })} aria-label={t('overview.share', { name })} onClick={onPress}>
      <HomeGlyph size={17} />
    </button>
  );
}

function InputArt({ icon }: { icon: ApiInput['icon'] }) {
  return (
    <span className="cx-upnext-art cx-ov-input" aria-hidden="true">
      <InputGlyph icon={icon} size={30} strokeWidth={1.1} />
    </span>
  );
}

/** The speaker goes there by itself, and comes on for it. With the heart it goes to the favourites, with the house to the inputs of Sonn. */
function SpeakerInputRow({
  input,
  zone,
  kept,
  onKept,
  onShare,
}: {
  input: ApiSpeakerInput;
  zone: ApiZoneState;
  /** As what the room keeps it, when it does. */
  kept?: ApiFavorite | undefined;
  /** It was kept or let go. */
  onKept: () => void;
  /** None where that cannot be done. */
  onShare?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  return (
    <Row
      art={<InputArt icon={input.icon} />}
      title={input.name}
      hint={t('house.listenIn', { room: zone.name })}
      aside={
        <span className="cx-ov-does">
          {onShare && <ShareKey name={input.name} onPress={onShare} />}
          <button
            type="button"
            className="cx-ov-keep"
            data-on={kept !== undefined || undefined}
            title={kept ? t('stage.favourite.remove') : t('overview.keep', { name: input.name })}
            aria-label={kept ? t('stage.favourite.remove') : t('overview.keep', { name: input.name })}
            onClick={() => void (kept ? api.removeFavorite(zone.id, kept.id) : api.addFavorite(zone.id, input.id, input.name)).then(onKept, () => undefined)}
          >
            <HeartGlyph size={17} filled={kept !== undefined} />
          </button>
        </span>
      }
      onPress={() => void api.selectInput(zone.id, input.id).catch(() => undefined)}
    />
  );
}

/** What is wired in, and where it plays when it does. */
function InputRow({ input, zone, channels }: { input: ApiInput; zone: ApiZoneState; channels: Channel[] }) {
  const api = useApi();
  const t = useT();
  const on = channels.filter(({ playing, music }) => playing && music.source?.kind === 'linein' && music.source.id === input.id);
  const where = on.flatMap(({ members }) => members.map(({ name }) => name)).join(' + ');
  const sounds = on.length > 0 || input.signal === true;
  return (
    <Row
      art={<InputArt icon={input.icon} />}
      title={input.name}
      sub={
        sounds ? (
          <>
            <Bars /> {where ? t('browse.sources.nowIn', { rooms: where }) : t('browse.sources.unheard')}
          </>
        ) : input.signal === false ? (
          t('browse.sources.off')
        ) : undefined
      }
      hint={t('house.listenIn', { room: zone.name })}
      onPress={() => void api.selectInput(zone.id, input.id).catch(() => undefined)}
    />
  );
}
