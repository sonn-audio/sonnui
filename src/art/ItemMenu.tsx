/**
 * What can be done with a track or a record besides playing it now.
 *
 * A row had one button and it did one thing: put the track at the end of the queue. Putting it
 * right after what plays, and keeping it on a list of the house, had no place to stand, and a row
 * with three buttons is a toolbar. So the one button opens a small menu: play next, add to queue,
 * put on a list. A record's own page opens the same menu from its `+ queue`, for the whole record,
 * and so does a right-click on a row or a sleeve.
 *
 * A list of the house is made here as well: `new list` at the head of the lists takes a name and
 * the track in one go, since a list is made the moment there is something to put on it. What can be
 * done to a list itself (another name, throwing it away) and to a track on one (taking it off)
 * stands in this menu too, on that list's own page.
 *
 * And it can be made a favourite, in any room and in more than one: a heart behind each it now is one in.
 *
 * What came from a streaming service goes in the library of its account from here, or out of it.
 *
 * One menu for the whole player, held above the pages, so a row only has to say what it is.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '@/state/SessionContext';
import { useApi } from '@/state/ServerContext';
import { BackGlyph, ForwardGlyph, HeartGlyph } from '@/art/glyphs';
import { useLeaving } from '@/art/movement';
import type { ContentItem } from '@/api/content';
import { useT } from '@/i18n';
import type { LibraryKind, LibraryState } from '@/api/client';
import type { ApiFavorite, ApiPlaylist, ApiZoneState } from '@/api/types';

/** A row's place on a list of the house: which list, and where on it. */
export type ListPlace = { listId: string; position: number };

type Asked = {
  item: ContentItem;
  /** Where the menu hangs: the button it came from, or the point that was pressed. */
  at: { left: number; right: number; top: number; bottom: number };
  place?: ListPlace | undefined;
  /** What to give the focus back to. */
  from: HTMLElement | null;
};

type Pane = 'actions' | 'lists' | 'rooms' | 'naming' | 'renaming';

interface ItemMenu {
  /** Open the menu for `item`, hanging from the element (or point) it was asked at. */
  open: (item: ContentItem, from: Element | { x: number; y: number }, place?: ListPlace) => void;
  /** The item the menu is open for, so its row can stay lit. */
  openFor: string | null;
  /** Whether this is a list of the house: one that can be renamed, emptied and thrown away here. */
  isOwnList: (id: string | undefined) => boolean;
  /** Counts up when a list changed, so a page that shows one reads it again. */
  revision: number;
  /** The list or the album that was thrown away last, so the page that showed it can leave. */
  deleted: string | null;
}

const Context = createContext<ItemMenu | null>(null);

/** The menu, or null where there is none to open (a page drawn outside the player's frame). */
export function useItemMenu(): ItemMenu | null {
  return useContext(Context);
}

/** How the library names what it deletes. */
const FILE_KINDS: Partial<Record<string, LibraryKind>> = { album: 'albums', artist: 'artists', track: 'tracks' };

const WIDTH = 232;
const GAP = 6;
const EDGE = 12;
const LEAVE_MS = 180;
/** How long the line that was pressed says what happened before the menu goes. */
const SAID_MS = 700;

export function ItemMenuProvider({ zone, zones, children }: { zone: ApiZoneState | null; /** The rooms it can be a favourite in. */ zones: ApiZoneState[]; children: React.ReactNode }) {
  const api = useApi();
  const t = useT();
  const admin = Boolean(useSession()?.admin);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [open, setOpen] = useState(false);
  const [pane, setPane] = useState<Pane>('actions');
  const [lists, setLists] = useState<ApiPlaylist[]>([]);
  const [revision, setRevision] = useState(0);
  const [deleted, setDeleted] = useState<string | null>(null);
  /* What the pressed line says while the menu is still up: the line's key and its word. */
  const [said, setSaid] = useState<{ key: string; word: string } | null>(null);
  const [sure, setSure] = useState(false);
  /* The rooms it was made a favourite in since the menu opened, and as which. */
  const [keptIn, setKeptIn] = useState<Record<number, ApiFavorite>>({});
  /* How it stands to the library at its service; null while that is not known, and where there is none. */
  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [name, setName] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const leave = useLeaving(open, LEAVE_MS);
  const closing = useRef<number>(0);

  const readLists = useCallback(() => {
    api.getPlaylists(0, 200).then(
      (page) => setLists(page.items),
      () => undefined,
    );
  }, [api]);
  useEffect(readLists, [readLists]);

  const wanted = open ? asked?.item.id : undefined;
  useEffect(() => {
    if (!wanted) {
      return;
    }
    let current = true;
    void api.getLibraryState(wanted).then((state) => current && setLibrary(state));
    return () => {
      current = false;
    };
  }, [api, wanted]);

  const close = useCallback(() => {
    window.clearTimeout(closing.current);
    setOpen(false);
    setAsked((was) => {
      was?.from?.focus({ preventScroll: true });
      return was;
    });
  }, []);

  const openMenu = useCallback<ItemMenu['open']>(
    (item, from, place) => {
      window.clearTimeout(closing.current);
      const rect = from instanceof Element ? from.getBoundingClientRect() : null;
      const at = rect
        ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
        : { left: (from as { x: number }).x, right: (from as { x: number }).x, top: (from as { y: number }).y, bottom: (from as { y: number }).y };
      setAsked({ item, at, place, from: from instanceof HTMLElement ? from : null });
      setPane('actions');
      setSaid(null);
      setSure(false);
      setKeptIn({});
      setLibrary(null);
      setName('');
      setOpen(true);
      readLists();
    },
    [readLists],
  );

  /* Gone on a press beside it, on Escape, and when the page under it moves. */
  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: PointerEvent): void => {
      if (!box.current?.contains(event.target as Node)) {
        close();
      }
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    const onMove = (event: Event): void => {
      if (!box.current?.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close]);

  /* Hung under the button, its right edge on the button's; above it where there is no room below. */
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!asked || !box.current) {
      return;
    }
    const height = box.current.offsetHeight;
    const left = Math.max(EDGE, Math.min(window.innerWidth - WIDTH - EDGE, asked.at.right - WIDTH));
    const below = asked.at.bottom + GAP;
    const top = below + height > window.innerHeight - EDGE ? Math.max(EDGE, asked.at.top - GAP - height) : below;
    setSpot({ left, top });
  }, [asked, pane, lists.length, library, leave.shown]);

  /* The first line has the focus, so the keyboard that opened it can go on. */
  useEffect(() => {
    if (open && pane !== 'naming' && pane !== 'renaming') {
      box.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    }
  }, [open, pane]);

  /** Do it, say on the line what happened, and go. A refusal stays to be read. */
  const act = (key: string, word: string, what: () => Promise<unknown>, then?: () => void): void => {
    if (said) {
      return;
    }
    what().then(
      () => {
        setSaid({ key, word });
        then?.();
        closing.current = window.setTimeout(close, SAID_MS);
      },
      () => {
        setSaid({ key, word: t('itemMenu.didNotWork') });
        closing.current = window.setTimeout(() => setSaid(null), SAID_MS * 2);
      },
    );
  };

  /** In a room's favourites, or out again. The menu stays: one thing often goes in several rooms. */
  const keepIn = (room: ApiZoneState): void => {
    if (!item || said) {
      return;
    }
    const was = keptIn[room.id];
    (was ? api.removeFavorite(room.id, was.id).then(() => null) : api.addFavorite(room.id, item.id, item.name)).then(
      (made) =>
        setKeptIn(({ [room.id]: _gone, ...rest }) => (made ? { ...rest, [room.id]: made } : rest)),
      () => {
        setSaid({ key: `room${room.id}`, word: t('itemMenu.didNotWork') });
        closing.current = window.setTimeout(() => setSaid(null), SAID_MS * 2);
      },
    );
  };

  const changed = (): void => {
    setRevision((n) => n + 1);
    readLists();
  };

  const item = asked?.item;
  /* Music on a disk of the house, which an admin may delete. */
  const fileKind = admin && item?.service === 'library' ? FILE_KINDS[item.kind] : undefined;
  const ownList = Boolean(item && lists.some((list) => list.id === item.id));
  const onList = asked?.place ? lists.find((list) => list.id === asked.place!.listId) : undefined;

  const line = (key: string, label: React.ReactNode, onPress: () => void, extra?: React.ReactNode): React.ReactNode => (
    <button type="button" className="cx-imenu-i" key={key} data-said={said?.key === key || undefined} onClick={onPress}>
      <span className="cx-imenu-word">{said?.key === key ? said.word : label}</span>
      {said?.key !== key && extra}
    </button>
  );

  const submitName = (): void => {
    const wanted = name.trim();
    if (!wanted || !item) {
      return;
    }
    if (pane === 'renaming') {
      act('name', t('itemMenu.renamed'), () => api.renamePlaylist(item.id, wanted), changed);
      return;
    }
    act('name', t('itemMenu.onList', { name: wanted }), () => api.createPlaylist(wanted).then((made) => api.addToPlaylist(made.id, item.id)), changed);
  };

  const menu = useMemo<ItemMenu>(
    () => ({
      open: openMenu,
      openFor: open && asked ? rowKey(asked.item.id, asked.place) : null,
      isOwnList: (id) => Boolean(id && lists.some((list) => list.id === id)),
      revision,
      deleted,
    }),
    [openMenu, open, asked, lists, revision, deleted],
  );

  return (
    <Context.Provider value={menu}>
      {children}
      {leave.shown && item && (
        <div
          className="cx-imenu"
          ref={box}
          role="menu"
          aria-label={item.name}
          data-leaving={leave.leaving || undefined}
          style={{ left: spot?.left ?? -9999, top: spot?.top ?? 0, width: WIDTH, visibility: spot ? undefined : 'hidden' }}
        >
          {pane === 'actions' && (
            <>
              {zone && item.playable && (
                <>
                  {line('next', t('itemMenu.playNext'), () => act('next', t('itemMenu.upNext'), () => api.queueNext(zone.id, item.id)))}
                  {line('queue', t('itemMenu.addToQueue'), () => act('queue', t('itemMenu.inQueue'), () => api.queueAppend(zone.id, item.id)))}
                  <hr className="cx-imenu-rule" />
                </>
              )}
              {line('lists', t('itemMenu.putOnList'), () => setPane('lists'), <ForwardGlyph size={12} />)}
              {item.playable && zones.length > 0 && line('rooms', t('itemMenu.favouriteIn'), () => setPane('rooms'), <ForwardGlyph size={12} />)}
              {onList && asked?.place && (
                <>
                  <hr className="cx-imenu-rule" />
                  {line('off', t('itemMenu.takeOff', { name: onList.name }), () =>
                    act('off', t('itemMenu.takenOff'), () => api.removeFromPlaylist(asked.place!.listId, asked.place!.position), changed),
                  )}
                </>
              )}
              {fileKind && (
                <>
                  <hr className="cx-imenu-rule" />
                  {line('files', sure ? t('itemMenu.deleteFilesSure') : t('itemMenu.deleteFiles'), () => {
                    if (!sure) {
                      setSure(true);
                      return;
                    }
                    act('files', t('itemMenu.filesGone'), () => api.deleteFromLibrary(fileKind, { id: item.id, name: item.name }), () => {
                      setDeleted(item.id);
                      changed();
                      void api.refreshCatalogue().catch(() => undefined);
                    });
                  })}
                </>
              )}
              {/* Last, since it comes when the service has answered: nothing moves under the finger. */}
              {library && !library.own && (
                <>
                  <hr className="cx-imenu-rule" />
                  {line('library', library.inLibrary ? t('itemMenu.outOfLibrary') : t('itemMenu.addToLibrary'), () =>
                    act('library', library.inLibrary ? t('itemMenu.leftLibrary') : t('itemMenu.inLibrary'), () =>
                      api.setInLibrary(item.id, !library.inLibrary),
                    ),
                  )}
                </>
              )}
              {ownList && (
                <>
                  <hr className="cx-imenu-rule" />
                  {line('rename', t('itemMenu.rename'), () => {
                    setName(item.name);
                    setPane('renaming');
                  })}
                  {line('delete', sure ? t('itemMenu.throwAwaySure') : t('itemMenu.throwAway'), () => {
                    if (!sure) {
                      setSure(true);
                      return;
                    }
                    act('delete', t('itemMenu.gone'), () => api.deletePlaylist(item.id), () => {
                      setDeleted(item.id);
                      changed();
                    });
                  })}
                </>
              )}
            </>
          )}

          {pane === 'lists' && (
            <>
              <button type="button" className="cx-imenu-lbl mono" onClick={() => setPane('actions')}>
                <BackGlyph size={12} /> {t('itemMenu.putOnListHead')}
              </button>
              {line('new', t('itemMenu.newList'), () => {
                setName('');
                setPane('naming');
              })}
              {lists.some((list) => list.id !== item.id) && <hr className="cx-imenu-rule" />}
              <div className="cx-imenu-lists">
                {lists
                  .filter((list) => list.id !== item.id)
                  .map((list) =>
                    line(
                      list.id,
                      list.name,
                      () => act(list.id, t('itemMenu.onList', { name: list.name }), () => api.addToPlaylist(list.id, item.id), changed),
                      <span className="cx-imenu-n mono">{list.tracks}</span>,
                    ),
                  )}
              </div>
            </>
          )}

          {pane === 'rooms' && (
            <>
              <button type="button" className="cx-imenu-lbl mono" onClick={() => setPane('actions')}>
                <BackGlyph size={12} /> {t('itemMenu.favouriteInHead')}
              </button>
              <div className="cx-imenu-lists">
                {zones.map((room) => line(`room${room.id}`, room.name, () => keepIn(room), keptIn[room.id] && <HeartGlyph size={13} filled />))}
              </div>
            </>
          )}

          {(pane === 'naming' || pane === 'renaming') && (
            <>
              <button type="button" className="cx-imenu-lbl mono" onClick={() => setPane(pane === 'naming' ? 'lists' : 'actions')}>
                <BackGlyph size={12} /> {pane === 'naming' ? t('itemMenu.newListHead') : t('itemMenu.renameHead')}
              </button>
              {said?.key === 'name' ? (
                <span className="cx-imenu-i" data-said>
                  <span className="cx-imenu-word">{said.word}</span>
                </span>
              ) : (
                <form
                  className="cx-imenu-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitName();
                  }}
                >
                  <input
                    className="cx-imenu-in"
                    autoFocus
                    value={name}
                    maxLength={80}
                    placeholder={t('itemMenu.namePlaceholder')}
                    aria-label={pane === 'naming' ? t('itemMenu.nameNew') : t('itemMenu.nameList')}
                    onChange={(event) => setName(event.target.value)}
                    onFocus={(event) => event.target.select()}
                  />
                  <button type="submit" className="cx-imenu-ok mono" disabled={!name.trim()}>
                    {pane === 'naming' ? t('itemMenu.make') : t('itemMenu.save')}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </Context.Provider>
  );
}

/** What a row calls itself to the menu: the same track twice on a list is two rows. */
export function rowKey(id: string, place?: ListPlace): string {
  return place ? `${id}@${place.position}` : id;
}
