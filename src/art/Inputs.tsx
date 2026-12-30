/**
 * What is wired in: each player as the thing it is.
 *
 * An input was a line in a list, a name and what it can do. But what one looks for there is not a
 * socket: it is the record on the turntable and the discs in the changer. So each has a piece of the
 * page: what lies on it large, as a record is shown anywhere else, its name, the room it plays in and
 * the way to put it on; and under it the sleeves of what is in it, or was on it before.
 *
 * Under them what arrives in a room by itself, a phone over AirPlay, say. The server has no list of
 * those: it is read off the rooms, so it says what the house receives now and not what it could.
 */
import { useEffect, useState } from 'react';
import type { ApiInput, ApiInputDetail, ApiZoneState } from '@/api/types';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { Changer } from '@/art/Changer';
import { Bars, ForwardGlyph, PlayGlyph } from '@/art/glyphs';
import { RecordEdge } from '@/art/Records';
import { useT } from '@/i18n';
import { bareAlbum, mainTitle } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

const RECEIVER_KINDS = new Set(['airplay', 'spotify', 'bluetooth', 'linein']);
/** The hints there is a word for; any other is a line-in. */
const KINDS = ['turntable', 'cd-player', 'computer', 'imac', 'ipod', 'mobile', 'radio', 'screen'] as const;

export function Inputs({
  zone,
  zones,
  inputs,
  onDone,
  onSetUp,
}: {
  zone: ApiZoneState | null;
  /** Every room: an input says which it is already playing in. */
  zones: ApiZoneState[];
  inputs: ApiInput[];
  onDone: () => void;
  /** An admin's way to wire one in, the line-in panel; none for anyone else. */
  onSetUp?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const wired = new Set(inputs.map((input) => input.id));
  const receiving = zones.filter(({ source }) => source && RECEIVER_KINDS.has(source.kind) && !(source.id && wired.has(source.id)));

  if (inputs.length === 0 && receiving.length === 0) {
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
    <div className="cx-wired">
      {inputs.map((input) => (
        <Player key={input.id} input={input} zone={zone} rooms={zones.filter(({ source }) => source?.kind === 'linein' && source.id === input.id)} onDone={onDone} />
      ))}
      {receiving.length > 0 && (
        <section className="cx-wired-one">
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

/** One place in the row under a player: a disc of the changer, or a record that was on it. */
type Lying = { key: string; place?: number; album: string; artist: string; cover: string | undefined; here: boolean };

function Player({ input, zone, rooms, onDone }: { input: ApiInput; zone: ApiZoneState | null; rooms: ApiZoneState[]; onDone: () => void }) {
  const api = useApi();
  const t = useT();
  /* The room it is read from: the one you are in, when that is one of them. */
  const on = rooms.find((room) => room.id === zone?.id) ?? rooms.find((room) => room.state === 'playing') ?? rooms[0];
  const inside = useInside(input.id, on);
  const playing = on?.state === 'playing';
  const changer = on?.source?.changer ?? inside?.changer ?? undefined;
  const turntable = input.icon === 'turntable';

  const lying: Lying[] = changer
    ? Array.from({ length: changer.discs }, (_, index) => {
        const disc = inside?.discs.find((one) => one.disc === index + 1);
        return {
          key: String(index + 1),
          place: index + 1,
          album: disc ? bareAlbum(disc.album) : '',
          artist: disc?.artist ?? '',
          cover: itemCoverCss(disc?.coverUrl ?? undefined),
          here: index + 1 === changer.disc,
        };
      })
    : (inside?.records ?? []).map((record) => ({
        key: record.id,
        album: bareAlbum(record.album),
        artist: record.artist,
        cover: itemCoverCss(record.coverUrl ?? undefined),
        here: playing && record.id === on?.source?.record?.id,
      }));
  /* What lies on it: what the room shows, else the disc the machine is on or the last record that was. */
  const last = lying.find((one) => one.here) ?? (changer ? undefined : lying[0]);
  /* The places of a changer are all there; of the records the one shown above is not said twice. */
  const row = changer ? lying : lying.filter((one) => one !== last);
  const cover = (playing && on.track?.coverUrl ? zoneSleeveCss(api, on, 640) : undefined) ?? last?.cover;
  const song = playing && on.track?.title && on.track.title !== input.name ? on.track : null;

  /* In this room already: there is nothing to put on, only to look at. */
  const here = playing && on.id === zone?.id;
  const put = (): void => {
    if (zone && !here) {
      void api.selectInput(zone.id, input.id);
    }
    onDone();
  };
  /* The machine is sent through the room that listens to it, so there has to be one. */
  const toDisc = (disc: number): Promise<void> => (on ? api.playDisc(on.id, disc) : Promise.resolve());
  const kind = changer ? 'changer' : (KINDS.find((one) => one === input.icon) ?? 'line-in');

  return (
    <section className="cx-wired-one" data-on={playing || undefined}>
      <div className="cx-wired-head" data-machine={changer ? '' : undefined}>
        <button type="button" className="cx-wired-go" onClick={put} disabled={!zone}>
          <span className="cx-wired-art" data-turntable={(turntable && Boolean(cover)) || undefined}>
            {turntable && cover && <RecordEdge />}
            <span className="cx-wired-cov" data-none={!cover || undefined} style={{ backgroundImage: cover }}>
              {!cover && <InputGlyph icon={input.icon} size={96} />}
            </span>
          </span>
          <span className="cx-wired-words">
            <span className="cx-wired-lbl mono">
              {playing && <Bars />}
              {[t(`browse.sources.kinds.${kind}`), playing ? t('browse.sources.nowIn', { rooms: rooms.map((room) => room.name).join(' + ') }) : ''].filter(Boolean).join(' · ')}
            </span>
            <span className="disp cx-wired-name">{input.name}</span>
            <span className="cx-wired-song">
              {song
                ? [mainTitle(song.title), song.artist].filter(Boolean).join(' — ')
                : last?.album
                  ? [last.album, last.artist].filter(Boolean).join(' — ')
                  : t(input.controllable ? 'browse.sources.controllable' : 'browse.sources.uncontrollable')}
            </span>
            {zone && (
              <span className="cx-wired-put mono">
                <i className="cx-wired-ring" aria-hidden="true">
                  {here ? <ForwardGlyph size={15} /> : <PlayGlyph size={15} />}
                </i>
                {here ? t('browse.sources.open') : t('browse.sources.playIn', { room: zone.name })}
              </span>
            )}
          </span>
        </button>
        {changer && (
          <div className="cx-wired-machine" {...(playing ? null : { inert: '' })}>
            <Changer lying changer={changer} discs={inside?.discs ?? []} playing={playing} onDisc={toDisc} />
          </div>
        )}
      </div>

      {row.length > 0 && (
        <>
          <h3 className="cx-wired-lbl cx-wired-in mono">{changer ? t('browse.sources.inside') : t('browse.sources.before', { count: row.length })}</h3>
          <ol className="cx-wired-row">
            {row.map((one) => {
              const known = one.album !== '';
              const inner = (
                <>
                  <span className="cx-wired-sleeve" data-none={!known || undefined} style={{ backgroundImage: one.cover }} />
                  <span className="cx-wired-album">
                    {one.place !== undefined && <i className="mono">{one.here && playing ? <Bars /> : one.place}</i>}
                    <span>{known ? one.album : t('stage.changer.unheard')}</span>
                  </span>
                  {one.artist && <span className="cx-wired-artist">{one.artist}</span>}
                </>
              );
              return (
                <li key={one.key} data-here={(one.here && playing) || undefined}>
                  {one.place !== undefined && playing && !one.here ? (
                    <button type="button" title={t('stage.changer.play', { disc: one.place })} onClick={() => void toDisc(one.place!).catch(() => undefined)}>
                      {inner}
                    </button>
                  ) : (
                    <span>{inner}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}

/**
 * An input as a drawing, from the server's hint, for one that has no sleeve to show.
 *
 * The hint is an open set, so the switch has a default rather than an exhaustive list; a value this
 * build has never seen gets the plain jack.
 */
function InputGlyph({ icon, size }: { icon: string; size: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 0.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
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
