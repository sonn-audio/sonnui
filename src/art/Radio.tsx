/**
 * The radio: what is on the air in the house, and every station there is to put on.
 *
 * It was one wall of logos from A to Z, each as large as a record, with the places they come from as
 * three words over it. A logo is not a sleeve, and a station is not looked up by its letter. So on top
 * stands what a radio is about, what is on now, or was on last, in the shape a player has on the page
 * of inputs (`Piece`); and under it the stations by where they come from, each source a line of its
 * own in the order it keeps them, the presets in the one they were given.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ApiZoneState } from '@/api/types';
import type { ContentItem } from '@/api/content';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { Bars, EmptyArtGlyph, ForwardGlyph } from '@/art/glyphs';
import { Piece } from '@/art/Inputs';
import { useItemMenu } from '@/art/ItemMenu';
import { useHouseLately } from '@/art/useHouseLately';
import { useT } from '@/i18n';
import { mainTitle } from '@/lib/title';
import { useApi, useServer } from '@/state/ServerContext';

/** One place stations come from, and what stands in it. */
type Shelf = { door: ContentItem; items: ContentItem[]; more: boolean };

/** What a source with a hundred stations shows of itself here; the rest is behind its name. */
const SHOWN = 20;
/** How many pieces stand on top when the house has not that many stations on. */
const PIECES = 2;

/** Two spellings of one station: a room says `Radio Paradise – Main Mix`, the list `Radio Paradise - Main Mix`. */
const key = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** A station's own name: without its source's, which stands over it, and without the number a cable box gave it. */
function called(name: string, source = ''): string {
  const bare = name.replace(/^\d{1,3}\s*\|\s*/, '');
  const rest = source && bare.toLowerCase().startsWith(source.toLowerCase()) ? bare.slice(source.length).replace(/^[\s\-–—:·]+/, '') : bare;
  return rest || bare || name;
}

/** Kept between visits, so the page stands at once and is read again behind it. */
let held: { root: string; shelves: Shelf[] } | null = null;

function useShelves(root: string | undefined): Shelf[] | null {
  const { content } = useServer();
  const [shelves, setShelves] = useState<Shelf[] | null>(held && held.root === root ? held.shelves : null);
  useEffect(() => {
    if (!root) {
      setShelves([]);
      return undefined;
    }
    let current = true;
    void (async () => {
      const doors = (await content.browse(root)).items.filter((item) => item.browsable);
      const read = await Promise.all(
        doors.map(async (door) => {
          const { items, total } = await content.browse(door.id, 0, SHOWN + 1);
          return { door, items: items.slice(0, SHOWN), more: Math.max(items.length, total ?? 0) > SHOWN };
        }),
      );
      /* What the house chose from everywhere comes before the channels of one broadcaster. */
      const filled = read.filter((shelf) => shelf.items.length > 0);
      const own = (shelf: Shelf): boolean => shelf.items.every((item) => called(item.name, shelf.door.name) !== called(item.name));
      const next = [...filled.filter((shelf) => !own(shelf)), ...filled.filter(own)];
      if (current) {
        held = { root, shelves: next };
        setShelves(next);
      }
    })().catch(() => current && setShelves((was) => was ?? []));
    return () => {
      current = false;
    };
  }, [content, root]);
  return shelves;
}

export function Radio({
  root,
  zone,
  zones,
  onOpen,
  onPlay,
  onDone,
}: {
  /** The radio service's own top; none when the server has no radio. */
  root: string | undefined;
  zone: ApiZoneState | null;
  zones: ApiZoneState[];
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  /** To the player, where what was put on stands. */
  onDone: () => void;
}) {
  const api = useApi();
  const t = useT();
  const menu = useItemMenu();
  const shelves = useShelves(root);
  const lately = useHouseLately(zones, true);

  const all = useMemo(() => new Map((shelves ?? []).flatMap((shelf) => shelf.items.map((item) => [key(item.name), { item, source: shelf.door.name }] as const))), [shelves]);

  /* What is on, a station once however many rooms it plays in, the room you are in first. */
  const on = new Map<string, ApiZoneState[]>();
  for (const room of [...zones].sort((a, b) => Number(b.id === zone?.id) - Number(a.id === zone?.id))) {
    const name = key(room.source?.name ?? '');
    if (room.state === 'playing' && name && (room.source?.kind === 'radio' || all.has(name))) {
      on.set(name, [...(on.get(name) ?? []), room]);
    }
  }
  /* Then what was on last, for as far as there is a place left. */
  const was = lately
    .map((late) => ({ late, ...all.get(key(late.title)) }))
    .filter((one): one is { late: (typeof lately)[number]; item: ContentItem; source: string } => one.item !== undefined && !on.has(key(one.item.name)))
    .slice(0, Math.max(0, PIECES - on.size));

  if (shelves === null) {
    return null;
  }
  if (shelves.length === 0 && on.size === 0) {
    return <p className="cx-browse-empty mono">{t('browse.radio.none')}</p>;
  }

  const put = (item: ContentItem): void => {
    onPlay(item);
    onDone();
  };

  return (
    <div className="cx-radio">
      {on.size + was.length > 0 && (
        <div className="cx-wired cx-radio-on">
          {[...on.entries()].map(([name, rooms]) => {
            const room = rooms[0]!;
            const item = all.get(name)?.item;
            const here = rooms.some((one) => one.id === zone?.id);
            /* The cover of the song took the place of the logo, which then stands before the name. */
            const logo = room.source?.station?.logoUrl ?? item?.coverUrl;
            const song = room.track?.title && key(room.track.title) !== name ? room.track : null;
            return (
              <Piece
                key={name}
                playing
                label={t('browse.radio.onIn', { rooms: rooms.map((one) => one.name).join(' + ') })}
                name={called(item?.name ?? room.source?.name ?? '')}
                mark={song?.coverUrl && logo && song.coverUrl !== logo ? itemCoverCss(logo) : undefined}
                line={song ? [mainTitle(song.title), song.artist].filter(Boolean).join(' — ') : ''}
                cover={(room.track?.coverUrl ? zoneSleeveCss(api, room) : undefined) ?? itemCoverCss(item?.coverUrl)}
                glyph={<EmptyArtGlyph size={96} />}
                room={zone?.name}
                here={here}
                disabled={!here && !item}
                onPress={() => (here || !item ? onDone() : put(item))}
              />
            );
          })}
          {was.map(({ late, item, source }) => (
            <Piece
              key={item.id}
              label={t('browse.radio.wasIn', { room: late.room })}
              name={called(item.name, source)}
              line={source}
              cover={itemCoverCss(item.coverUrl)}
              glyph={<EmptyArtGlyph size={96} />}
              room={zone?.name}
              disabled={!zone}
              onPress={() => put(item)}
            />
          ))}
        </div>
      )}

      {shelves.map(({ door, items, more }) => (
        <section className="cx-radio-shelf" key={door.id}>
          <h2 className="cx-wired-lbl mono">
            {more ? (
              <button type="button" onClick={() => onOpen(door)}>
                {door.name}
                <ForwardGlyph size={10} />
              </button>
            ) : (
              door.name
            )}
          </h2>
          <ul className="cx-stations">
            {items.map((item) => {
              const rooms = on.get(key(item.name));
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="cx-station"
                    data-on={rooms ? '' : undefined}
                    aria-label={t('browse.playItem', { name: item.name })}
                    disabled={!zone}
                    onClick={() => (item.browsable && !item.playable ? onOpen(item) : rooms?.some((one) => one.id === zone?.id) ? onDone() : onPlay(item))}
                    onContextMenu={(event) => {
                      if (menu && item.playable) {
                        event.preventDefault();
                        menu.open(item, { x: event.clientX, y: event.clientY });
                      }
                    }}
                  >
                    <span className="cx-station-logo" style={{ backgroundImage: itemCoverCss(item.coverUrl) }}>
                      {!item.coverUrl && <EmptyArtGlyph size={26} />}
                    </span>
                    <span className="cx-station-name">
                      {rooms && <Bars />}
                      <span>{called(item.name, door.name)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
