/**
 * What every room keeps, side by side: the page where the favourites of the house are arranged.
 *
 * A favourite belongs to a room, and its place in the list does something there: the first is what a quiet
 * room has ready, and a wall button goes through the others from there. So this is never one heap of everything
 * that is kept, but a list per room, numbered, in the house's own order. It is the list the Loxone app has.
 *
 * A row is carried to another place by its grip, as in the room's sheet. Pressed, it opens under itself with
 * what can be done to it: put on in its room, another name, in or out of the buttons' round, which other rooms
 * have it as well. Playing stays the sheet's business, where the room is the one you are in: here a press that
 * played would start music in a room somebody else is in.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiFavorite, ApiZoneState } from '@/api/types';
import { itemCoverCss } from '@/art/cover';
import { BackGlyph, ChevronGlyph, EmptyArtGlyph, GripGlyph } from '@/art/glyphs';
import { KeptAside, useKept } from '@/art/Kept';
import { Toggle } from '@/art/setup/parts';
import { useT } from '@/i18n';
import { useServer } from '@/state/ServerContext';

/** More than any room keeps. */
const PAGE = 500;

type Lists = Record<number, ApiFavorite[]>;

/** The same thing in another room: by what it plays, or by its name where that is not said. */
function same(a: ApiFavorite, b: ApiFavorite): boolean {
  return a.source || b.source ? a.source === b.source : a.name === b.name;
}

/** Every room's list, each read again when the server says it changed. */
function useLists(ids: string): { lists: Lists; refresh: (zoneId: number) => void } {
  const { api, store } = useServer();
  const [lists, setLists] = useState<Lists>({});
  const refresh = useCallback(
    (zoneId: number): void => {
      api.getFavorites(zoneId, 0, PAGE).then(
        ({ items }) => setLists((all) => ({ ...all, [zoneId]: items })),
        () => undefined,
      );
    },
    [api],
  );
  useEffect(() => {
    const zones = ids.split(',').filter(Boolean).map(Number);
    zones.forEach(refresh);
    return store.subscribeCollections((zoneId, kind) => {
      if (kind === 'favorites' && zones.includes(zoneId)) refresh(zoneId);
    });
  }, [store, ids, refresh]);
  return { lists, refresh };
}

export function Favourites({ zones, currentId, phone = false, onBack }: { zones: ApiZoneState[]; currentId: number | null; /** One room at a time. */ phone?: boolean; onBack: () => void }) {
  const t = useT();
  const { lists, refresh } = useLists(zones.map(({ id }) => id).join());
  const [picked, setPicked] = useState(currentId);
  /* One row is open at a time in the whole house. */
  const [open, setOpen] = useState<string | null>(null);
  const shown = zones.find(({ id }) => id === picked) ?? zones[0];
  const columns = phone ? (shown ? [shown] : []) : zones;
  return (
    <div className="cx-home cx-favs">
      <header className="cx-home-head">
        <div className="cx-home-head-words">
          <button type="button" className="cx-home-lbl mono cx-favs-back" data-act onClick={onBack}>
            {phone && <BackGlyph size={13} />}
            {t('favourites.back')}
          </button>
          <h1 className="cx-home-greet">{t('favourites.title')}</h1>
          <p className="cx-favs-lead">{t('favourites.lead')}</p>
        </div>
      </header>
      {phone && (
        <nav className="cx-favs-rooms mono" aria-label={t('favourites.rooms')}>
          {zones.map(({ id, name }) => (
            <button type="button" key={id} data-on={id === shown?.id || undefined} aria-pressed={id === shown?.id} onClick={() => setPicked(id)}>
              {name}
            </button>
          ))}
        </nav>
      )}
      <div className="cx-favs-cols">
        {columns.map((zone) => (
          <Column key={zone.id} zone={zone} zones={zones} lists={lists} open={open} onOpen={setOpen} onChanged={refresh} />
        ))}
      </div>
    </div>
  );
}

function Column({
  zone,
  zones,
  lists,
  open,
  onOpen,
  onChanged,
}: {
  zone: ApiZoneState;
  zones: ApiZoneState[];
  lists: Lists;
  open: string | null;
  onOpen: (key: string | null) => void;
  onChanged: (zoneId: number) => void;
}) {
  const t = useT();
  const read = lists[zone.id];
  const items = read ?? NOTHING;
  const changed = useCallback(() => onChanged(zone.id), [onChanged, zone.id]);
  const kept = useKept(zone.id, items, true, changed);
  return (
    <section className="cx-favs-room" aria-label={zone.name}>
      <header className="cx-favs-head">
        <h2>{zone.name}</h2>
        <KeptAside kept={kept} />
      </header>
      {read && kept.shown.length === 0 && !kept.held && <p className="cx-favs-none">{t('favourites.none')}</p>}
      <ol>
        {kept.shown.map((item, index) => {
          const id = String(item.id);
          const key = `${zone.id}:${id}`;
          const on = open === key;
          return (
            <li
              key={item.id}
              className="cx-favrow"
              data-qid={id}
              data-open={on || undefined}
              data-dragging={kept.dragId === id || undefined}
              data-over={kept.landing(id)}
              data-leaving={kept.leaving === item.id || undefined}
            >
              <div className="cx-favrow-line">
                <button type="button" className="cx-favrow-main" aria-expanded={on} onClick={() => onOpen(on ? null : key)}>
                  <span className="cx-favrow-at mono">{index + 1}</span>
                  <span className="cx-favrow-cov" style={{ backgroundImage: itemCoverCss(item.coverUrl) }}>
                    {!item.coverUrl && <EmptyArtGlyph size={18} />}
                  </span>
                  <span className="cx-favrow-txt">
                    <span className="cx-favrow-name">{item.name}</span>
                    <span className="cx-favrow-sub">{subOf(item, item.inRound === false && t('favourites.skipped'))}</span>
                  </span>
                  <ChevronGlyph size={12} className="cx-favrow-more" />
                </button>
                {kept.shown.length > 1 && (
                  <span className="cx-favrow-grip" onPointerDown={kept.grip(id)} role="presentation" title={t('rail.dragToReorder')}>
                    <GripGlyph size={16} />
                  </span>
                )}
              </div>
              {on && (
                <Open
                  item={item}
                  zone={zone}
                  zones={zones}
                  lists={lists}
                  onChanged={onChanged}
                  onRemove={() => {
                    onOpen(null);
                    kept.remove(item);
                  }}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const NOTHING: ApiFavorite[] = [];

function subOf(item: ApiFavorite, skipped: string | false): string {
  const from = [item.artist, item.album].filter((part) => part && part !== item.name).join(' — ');
  return [from, skipped].filter(Boolean).join(' · ');
}

/** What can be done to one of them. Each is done as it is pressed, and the list shows it. */
function Open({ item, zone, zones, lists, onChanged, onRemove }: { item: ApiFavorite; zone: ApiZoneState; zones: ApiZoneState[]; lists: Lists; onChanged: (zoneId: number) => void; onRemove: () => void }) {
  const { api } = useServer();
  const t = useT();
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.name]);
  const [failed, setFailed] = useState(false);
  /* The rooms that are being told, so a second press does not ask twice. */
  const [busy, setBusy] = useState<number[]>([]);
  const dropped = useRef(false);

  const tell = (what: Promise<unknown>, zoneId: number): Promise<void> =>
    what.then(
      () => setFailed(false),
      () => setFailed(true),
    ).then(() => onChanged(zoneId));

  const rename = (): void => {
    const wanted = name.trim();
    if (dropped.current || !wanted || wanted === item.name) {
      dropped.current = false;
      setName(item.name);
      return;
    }
    void tell(api.renameFavorite(zone.id, item.id, wanted), zone.id);
  };

  const inRoom = (other: ApiZoneState): void => {
    if (busy.includes(other.id)) return;
    const there = lists[other.id]?.find((one) => same(one, item));
    setBusy((all) => [...all, other.id]);
    void tell(there ? api.removeFavorite(other.id, there.id) : api.copyFavorite({ zoneId: zone.id, id: item.id }, other.id), other.id).then(() =>
      setBusy((all) => all.filter((id) => id !== other.id)),
    );
  };

  const others = zones.filter(({ id }) => id !== zone.id);
  const round = item.inRound !== false;
  return (
    <div className="cx-favrow-open">
      <input
        className="cx-favrow-in"
        value={name}
        maxLength={80}
        aria-label={t('favourites.name')}
        onChange={(event) => setName(event.target.value)}
        onBlur={rename}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            event.stopPropagation();
            dropped.current = true;
            event.currentTarget.blur();
          }
        }}
      />
      {others.length > 0 && (
        <div className="cx-favrow-in-rooms" role="group" aria-label={t('favourites.alsoIn')}>
          <span className="cx-home-lbl mono">{t('favourites.alsoIn')}</span>
          <div>
            {others.map((other) => {
              const has = Boolean(lists[other.id]?.some((one) => same(one, item)));
              return (
                <button type="button" key={other.id} aria-pressed={has} data-on={has || undefined} disabled={!lists[other.id] || busy.includes(other.id)} onClick={() => inRoom(other)}>
                  {other.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="cx-favrow-round">
        <span>{t('favourites.round')}</span>
        <Toggle on={round} title={t('favourites.round')} onChange={(on) => void tell(api.setFavoriteInRound(zone.id, item.id, on), zone.id)} />
      </div>
      <div className="cx-favrow-acts mono">
        {item.source && (
          <button type="button" onClick={() => void tell(api.playFavorite(zone.id, item.id), zone.id)}>
            {t('favourites.playIn', { room: zone.name })}
          </button>
        )}
        <button type="button" onClick={onRemove}>
          {t('favourites.remove')}
        </button>
      </div>
      {failed && (
        <p className="cx-favrow-failed" role="alert">
          {t('favourites.failed')}
        </p>
      )}
    </div>
  );
}
