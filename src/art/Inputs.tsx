/**
 * What is wired in: each player as the thing it is.
 *
 * An input was a line in a list, a name and what it can do. But what one looks for there is not a
 * socket: it is the record on the turntable and the disc in the player. So each has a piece of the
 * page, a band of its own: what sounds on it large, as a record is shown anywhere else, and an empty
 * sleeve while it is off; its name, the room it plays in and the way to listen to it; and on the same line
 * the last few records that were on it, or the discs that lie in it, to put on; all of them are in Music's
 * collection. What sounds has its colour behind it. An input is listened to and not played: what comes out of it is not ours to say.
 *
 * Under them the inputs of the speaker of the room you are in, which are that room's alone (`LocalInputs`).
 *
 * Last what arrives in a room by itself, a phone over AirPlay, say. The server has no list of
 * those: it is read off the rooms, so it says what the house receives now and not what it could.
 */
import { useEffect, useState } from 'react';
import type { ApiInput, ApiInputDetail, ApiZoneState } from '@/api/types';
import { largeItemCoverCss, zoneSleeveCss } from '@/art/cover';
import { Bars, ChangerGlyph, ControlGlyph, ForwardGlyph, SpeakerGlyph } from '@/art/glyphs';
import { LocalInputRows, useLocalInputs } from '@/art/LocalInputs';
import { isUnheard } from '@/art/Unheard';
import { mediumOf, type HeldRecord, type Medium } from '@/art/Collection';
import { DiscTile, RecordEdge, RecordTile } from '@/art/Records';
import { useFavorites } from '@/art/useCollections';
import { useT } from '@/i18n';
import { bareAlbum, mainTitle } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

const RECEIVER_KINDS = new Set(['airplay', 'spotify', 'bluetooth', 'linein']);
/** The hints there is a word for; any other is a line-in. */
const KINDS = ['turntable', 'cd-player', 'cassette', 'tv', 'phone', 'computer', 'imac', 'ipod', 'mobile', 'radio', 'screen'] as const;

export function Inputs({
  zone,
  zones,
  inputs,
  onOpen,
  onCollection,
  onDone,
  onSetUp,
  locals = false,
}: {
  zone: ApiZoneState | null;
  /** Every room: an input says which it is already playing in. */
  zones: ApiZoneState[];
  inputs: ApiInput[];
  /** To the page of a record. */
  onOpen: (held: HeldRecord) => void;
  /** To all of them. */
  onCollection: (medium: Medium) => void;
  onDone: () => void;
  /** An admin's way to wire one in, the line-in panel; none for anyone else. */
  onSetUp?: (() => void) | undefined;
  /** Those of the room's speaker as well; on a phone they are in the room's sheet. */
  locals?: boolean;
}) {
  const api = useApi();
  const t = useT();
  const asks = locals && zone ? zone.id : null;
  const local = useLocalInputs(asks, onSetUp !== undefined);
  const { favorites, refresh } = useFavorites(asks);
  const wired = new Set(inputs.map((input) => input.id));
  const playedIn = (input: ApiInput): ApiZoneState[] => zones.filter(({ source }) => source?.kind === 'linein' && source.id === input.id);
  const receiving = zones.filter(({ source }) => source && RECEIVER_KINDS.has(source.kind) && !(source.id && wired.has(source.id)));

  if (inputs.length === 0 && receiving.length === 0 && local.inputs.length === 0) {
    /* An empty room, not an empty page: say what would appear here and where it is set up. */
    return (
      <div className="cx-inputs-empty">
        <p className="cx-browse-empty mono">{t('browse.sources.nothingWired')}</p>
        <p className="cx-inputs-empty-txt">{t('browse.sources.wireSomething')}</p>
        {onSetUp && (
          <button type="button" className="cx-inputs-empty-go mono" onClick={onSetUp}>
            {t('browse.sources.setOneUp')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="cx-wired" data-bands>
      {inputs.map((input) => (
        <Player key={input.id} input={input} zone={zone} rooms={playedIn(input)} onOpen={onOpen} onCollection={onCollection} onDone={onDone} />
      ))}
      {zone && local.inputs.length > 0 && (
        <section className="cx-wired-one" data-wide>
          <h2 className="cx-wired-lbl mono">{[t('overview.localInputs'), zone.name].join(' · ')}</h2>
          <LocalInputRows local={local} zone={zone} favorites={favorites} onFavorites={refresh} />
        </section>
      )}
      {receiving.length > 0 && (
        <section className="cx-wired-one" data-wide>
          <h2 className="cx-wired-lbl mono">{t('browse.sources.arriving')}</h2>
          <ul className="cx-wired-got">
            {receiving.map((room) => (
              <li className="cx-upnext-item" key={room.id}>
                <span className="cx-upnext-art" style={{ backgroundImage: zoneSleeveCss(api, room, 160) }} aria-hidden="true" />
                <span className="cx-upnext-txt">
                  <span className="cx-upnext-title">{room.track?.title ? mainTitle(room.track.title) : t(`browse.sources.state.${room.state}`)}</span>
                  <i className="cx-upnext-artist">{[room.source?.name || room.source?.kind, room.name].join(' · ')}</i>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** What lies in or on an input. Asked again when the room that plays it says something else is on. */
function useInside(id: string, on: ApiZoneState | undefined): ApiInputDetail | null {
  const api = useApi();
  const [inside, setInside] = useState<ApiInputDetail | null>(null);
  const { changer, record } = on?.source ?? {};
  useEffect(() => {
    let live = true;
    /* A server that does not tell yet leaves the player with its name. */
    api.getInput(id).then((next) => live && setInside(next), () => undefined);
    return () => {
      live = false;
    };
  }, [api, id, on?.id, on?.track?.title, changer?.disc, record?.id]);
  return inside;
}

/** The room an input is read from: the one you are in, when it plays there. */
function readFrom(rooms: ApiZoneState[], zone: ApiZoneState | null): ApiZoneState | undefined {
  return rooms.find((room) => room.id === zone?.id) ?? rooms.find((room) => room.state === 'playing') ?? rooms[0];
}

/** How many of the last ones stand beside their machine; the rest is in Music. */
const LATELY = 6;

function Player({
  input,
  zone,
  rooms,
  onOpen,
  onCollection,
  onDone,
}: {
  input: ApiInput;
  zone: ApiZoneState | null;
  rooms: ApiZoneState[];
  onOpen: (held: HeldRecord) => void;
  onCollection: (medium: Medium) => void;
  onDone: () => void;
}) {
  const api = useApi();
  const t = useT();
  const on = readFrom(rooms, zone);
  const inside = useInside(input.id, on);
  const playing = on?.state === 'playing';
  const changer = on?.source?.changer ?? inside?.changer ?? undefined;
  const turntable = (input.type ?? input.icon) === 'turntable';

  const records = inside?.records ?? [];
  /* A record goes on turning when nobody listens, and is put on by hand. */
  const unheard = isUnheard(input, rooms);
  const sounds = unheard || (playing && input.signal !== false);
  /* What sounds: as the room shows it, else the disc or the record that is known to be on. Off, there is nothing. */
  const record = on?.source?.record?.id ?? inside?.record?.id;
  const lies = !sounds ? undefined : changer ? inside?.discs.find((one) => one.disc === changer.disc) : records.find((one) => one.id === record);
  const cover = sounds ? ((playing && on.track?.coverUrl ? zoneSleeveCss(api, on) : undefined) ?? largeItemCoverCss(lies?.coverUrl ?? undefined)) : undefined;
  const song = sounds && playing && on.track?.title && on.track.title !== input.name ? on.track : null;

  /* In this room already: there is nothing to put on, only to look at. */
  const here = playing && on.id === zone?.id;
  const put = (): void => {
    if (zone && !here) {
      void api.selectInput(zone.id, input.id);
    }
    onDone();
  };
  /* A disc is chosen by pressing it, also from here: the room goes to the changer first, which waits for it. */
  const toDisc = (disc: number): void => {
    if (!zone) return;
    const there = on?.id === zone.id ? Promise.resolve() : api.selectInput(zone.id, input.id);
    void there.then(() => api.playDisc(zone.id, disc)).catch(() => undefined);
    onDone();
  };
  const medium = changer ? 'cd' : mediumOf(input);
  const lying = changer ? (inside?.discs ?? []).filter((disc) => disc.album) : [];
  /* A changer that stands still does not start for being chosen: that is what a disc is for. */
  const waits = !playing && changer !== undefined;
  const kind = changer ? 'changer' : (KINDS.find((one) => one === input.type) ?? KINDS.find((one) => one === input.icon) ?? 'line-in');

  return (
    <Piece
      playing={playing}
      sounds={sounds}
      label={
        unheard
          ? t('browse.sources.unheard')
          : [t(`browse.sources.kinds.${kind}`), playing ? t('browse.sources.nowIn', { rooms: rooms.map((room) => room.name).join(' + ') }) : ''].filter(Boolean).join(' · ')
      }
      name={input.name}
      line={
        song
          ? [mainTitle(song.title), song.artist].filter(Boolean).join(' — ')
          : lies?.album
            ? [bareAlbum(lies.album), lies.artist].filter(Boolean).join(' — ')
            : input.signal === false
              ? t('browse.sources.off')
              : t(input.controllable ? 'browse.sources.controllable' : 'browse.sources.uncontrollable')
      }
      cover={cover}
      glyph={changer ? <ChangerGlyph discs={changer.discs} disc={changer.disc} /> : <InputGlyph icon={input.icon} size={96} />}
      turntable={turntable}
      room={zone?.name}
      here={here}
      disabled={!zone}
      goShort={t('browse.sources.listen')}
      go={here || !zone ? undefined : waits ? t('browse.sources.chooseDisc') : t('house.listenIn', { room: zone.name })}
      goes={waits ? null : <SpeakerGlyph size={24} waves />}
      onPress={put}
    >
      {records.length > 0 && (
        <div className="cx-wired-shelf">
          <div className="cx-wired-shelf-head mono">
            <span className="cx-upnext-lbl">{t(lying.length > 0 ? 'browse.sources.inChanger' : 'browse.sources.lately')}</span>
            <button type="button" className="cx-wire mono" title={t(medium === 'cd' ? 'rail.cdCollection' : 'rail.collection')} onClick={() => onCollection(medium)}>
              {t('collection.allOf', { count: records.length })}
              <ForwardGlyph size={11} />
            </button>
          </div>
          <ol className="cx-record-shelf">
            {lying.length > 0
              ? lying.map((disc) => (
                  <li key={disc.disc}>
                    <DiscTile disc={disc} onDisc={() => toDisc(disc.disc)} />
                  </li>
                ))
              : records.slice(0, LATELY).map((one) => (
                  <li key={one.id}>
                    <RecordTile record={one} onOpen={() => onOpen({ record: one, inputId: input.id, medium })} />
                  </li>
                ))}
          </ol>
        </div>
      )}
    </Piece>
  );
}

/**
 * One thing that sounds, or could: what is on it large, what it is and where it plays, its name, and
 * the way to put it on in the room you are in. An input here, a station on the page of the radio.
 */
export function Piece({
  playing = false,
  sounds = playing,
  label,
  name,
  mark,
  line,
  cover,
  glyph,
  turntable = false,
  room,
  here = false,
  disabled = false,
  go,
  goShort,
  goes = <ControlGlyph kind="play" />,
  onPress,
  children,
}: {
  playing?: boolean;
  /** There is sound on it, whether a room plays it or not. */
  sounds?: boolean;
  label: string;
  name: string;
  /** Its own mark, small before the name: a station's logo. */
  mark?: string | undefined;
  line: string;
  cover: string | undefined;
  /** What stands there without a cover. */
  glyph: React.ReactNode;
  /** A record comes out of its sleeve. */
  turntable?: boolean;
  /** The room it would be put on in. */
  room: string | undefined;
  /** It plays there already: there is only to look at it. */
  here?: boolean;
  disabled?: boolean;
  /** What a press does, when that is something else than to play it in the room. */
  go?: string | undefined;
  /** The same without the room, for a phone: there the room stands right above it, in the page's head. */
  goShort?: string | undefined;
  /** Its figure, before the words; without one the press only leads on, and the arrow stands after them. */
  goes?: React.ReactNode;
  onPress: () => void;
  /** What stands past it on the same line. */
  children?: React.ReactNode;
}) {
  const t = useT();
  return (
    <section className="cx-wired-one" data-on={playing || sounds || undefined}>
      {sounds && cover && <span className="cx-wired-wash" style={{ backgroundImage: cover }} aria-hidden="true" />}
      <button type="button" className="cx-wired-go" onClick={onPress} disabled={disabled}>
        <span className="cx-wired-art" data-turntable={(turntable && Boolean(cover)) || undefined}>
          {turntable && cover && <RecordEdge />}
          <span className="cx-wired-cov" data-none={!cover || undefined} style={{ backgroundImage: cover }}>
            {!cover && glyph}
          </span>
        </span>
        <span className="cx-wired-words">
          <span className="cx-wired-lbl mono">
            {sounds && <Bars />}
            {label}
          </span>
          <span className="disp cx-wired-name">
            {mark && <span className="cx-wired-mark" style={{ backgroundImage: mark }} aria-hidden="true" />}
            {name}
          </span>
          {line && <span className="cx-wired-song">{line}</span>}
          {room && (
            <span className="cx-wired-put mono">
              {!here && goes && (
                <i className="cx-wired-fig" aria-hidden="true">
                  {goes}
                </i>
              )}
              {here || !goes ? (
                (go ?? t('browse.sources.open'))
              ) : (
                <>
                  <span className="cx-wired-far">{go ?? t('browse.sources.playIn', { room })}</span>
                  <span className="cx-wired-near" aria-hidden="true">
                    {goShort ?? t('browse.play')}
                  </span>
                </>
              )}
              {(here || !goes) && <ForwardGlyph size={12} />}
            </span>
          )}
        </span>
      </button>
      {children}
    </section>
  );
}

/**
 * An input as a drawing, from the server's hint, for one that has no sleeve to show.
 *
 * The hint is an open set, so the switch has a default rather than an exhaustive list; a value this
 * build has never seen gets the plain jack.
 */
export function InputGlyph({ icon, size, strokeWidth = 0.6 }: { icon: string; size: number; /** Heavier where it is drawn small. */ strokeWidth?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (icon) {
    case 'turntable':
      return (
        <svg {...common}>
          <circle cx="11" cy="12" r="7.5" />
          <circle cx="11" cy="12" r="1.6" />
          <path d="M19 5v9" />
          <circle cx="19" cy="15.5" r="1.5" />
        </svg>
      );
    case 'cd-player':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="2.4" />
          <path d="M12 3.5v4M12 16.5v4" />
        </svg>
      );
    case 'screen':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="12" rx="1.5" />
          <path d="M8 21h8" />
        </svg>
      );
    case 'computer':
    case 'imac':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="13" rx="2" />
          <path d="M3 13h18M10 21h4M12 17v4" />
        </svg>
      );
    case 'mobile':
    case 'ipod':
      return (
        <svg {...common}>
          <rect x="7" y="2" width="10" height="20" rx="2" />
          <path d="M11 18h2" />
        </svg>
      );
    case 'radio':
      return (
        <svg {...common}>
          <rect x="3" y="8" width="18" height="12" rx="2" />
          <path d="M7 8l10-5" />
          <circle cx="8.5" cy="14" r="2.5" />
          <path d="M14 12h4M14 16h4" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M4 9v6M8 6v12M12 3v18M16 7v10M20 10v4" />
        </svg>
      );
  }
}
