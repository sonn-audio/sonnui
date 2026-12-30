/**
 * The radio: what is on the air in the house, and every station there is to put on.
 *
 * It was one wall of logos from A to Z, each as large as a record, with the places they come from as
 * three words over it. A logo is not a sleeve, and a station is not looked up by its letter. So on top
 * stands what a radio is about, what is on now, or was on last, in the shape a player has on the page
 * of inputs (`Piece`); and under it the stations by where they come from, each source a line of its
 * own in the order it keeps them, the presets in the one they were given.
 */
import { useMemo } from 'react';
import type { ApiZoneState } from '@/api/types';
import type { ContentItem } from '@/api/content';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { Bars, EmptyArtGlyph, ForwardGlyph } from '@/art/glyphs';
import { Piece } from '@/art/Inputs';
import { useItemMenu } from '@/art/ItemMenu';
import { useHouseLately } from '@/art/useHouseLately';
import { useT } from '@/i18n';
import { mainTitle } from '@/lib/title';
import { called, stationKey, useShelves } from '@/art/stations';
import { useApi } from '@/state/ServerContext';

/** How many pieces stand on top when the house has not that many stations on. */
const PIECES = 2;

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

  const all = useMemo(() => new Map((shelves ?? []).flatMap((shelf) => shelf.items.map((item) => [stationKey(item.name), { item, source: shelf.door.name }] as const))), [shelves]);

  /* What is on, a station once however many rooms it plays in, the room you are in first. */
  const on = new Map<string, ApiZoneState[]>();
  for (const room of [...zones].sort((a, b) => Number(b.id === zone?.id) - Number(a.id === zone?.id))) {
    const name = stationKey(room.source?.name ?? '');
    if (room.state === 'playing' && name && (room.source?.kind === 'radio' || all.has(name))) {
      on.set(name, [...(on.get(name) ?? []), room]);
    }
  }
  /* Then what was on last, for as far as there is a place left. */
  const was = lately
    .map((late) => ({ late, ...all.get(stationKey(late.title)) }))
    .filter((one): one is { late: (typeof lately)[number]; item: ContentItem; source: string } => one.item !== undefined && !on.has(stationKey(one.item.name)))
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
            const logo = room.source?.station?.logoUrl ?? item?.coverUrl;
            const song = room.track?.title && stationKey(room.track.title) !== name ? room.track : null;
            return (
              <Piece
                key={name}
                playing
                label={t('browse.radio.onIn', { rooms: rooms.map((one) => one.name).join(' + ') })}
                name={called(item?.name ?? room.source?.name ?? '')}
                mark={itemCoverCss(logo)}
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
              mark={itemCoverCss(item.coverUrl)}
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
              const rooms = on.get(stationKey(item.name));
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
