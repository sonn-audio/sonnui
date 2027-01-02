/**
 * Discover: what the services put forward, as the page Music opens on.
 *
 * The front of Music is the house's own collection, and a collection is a filing cabinet: eight
 * hundred albums from A, which is where to go with a name in mind and nowhere to go without
 * one. Each service has the other kind of page — new releases, lists made for this account, the
 * records it sets beside the ones already played — and each kept it behind its own door, to be
 * found by narrowing the collection to that service first.
 *
 * So it stands here once, across services, in front of the kinds, and on one screen as Home is:
 * one record large, four more beside it as a list, and under them the shelves as the services
 * name them, as words on a line with the one chosen as a row of sleeves. The server reads the
 * fronts and makes one page of them — which shelves there are, what two services share. Composed
 * here is how the page begins: with what is new (`newFirst`), and which records stand at the top
 * (`todaysPicks`).
 *
 * It is measured as Home is (`app.css`), and chosen from as Home is: pointing at a sleeve, beside the large one or
 * under it, brings it forward with its name and its light; leaving it, the one of today comes back.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ContentItem, DiscoverShelf } from '@/api/content';
import { DAY, Tile, Waiting } from '@/art/Browse';
import { itemCoverCss, largeItemCoverCss } from '@/art/cover';
import { Crossfade } from '@/art/Crossfade';
import { ControlGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { BACK_MS, REST_MS, sizeOf } from '@/art/Listen';
import { Motion } from '@/art/Motion';
import { useLight } from '@/art/PaneLight';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { captureCoverFrom } from '@/shell/coverMorph';
import { t, useT } from '@/i18n';
import { splitTitle } from '@/lib/title';

type Pick = { item: ContentItem; shelf: DiscoverShelf };

/** How many stand at the top: one large and four beside it. */
const PICKS = 5;

/** The most sleeves the chosen shelf shows; as many as fit the row are drawn, the rest is behind its `all`. */
const ROW = 12;

/** What the services call their new releases, each in the languages it is asked in (`foldedName`). */
const NEW_RELEASES = new Set([
  'newreleases',
  'nieuwereleases',
  'neuerscheinungen',
  'nouveautes',
  'nuoveuscite',
  'novedades',
  'neueveroffentlichungen',
  'nouvellessorties',
  'nuevoslanzamientos',
  'novita',
]);

const foldedName = (name: string): string => name.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

const isNew = (shelf: DiscoverShelf): boolean => NEW_RELEASES.has(foldedName(shelf.name));

/**
 * The shelves with what is new in front.
 *
 * A service opens its own front on the lists it made for the listener, and those have a drawn cover
 * and no record behind it. One service can have two shelves of new records, one in its own words and
 * one in the account's language: here they are one, their sleeves taken in turn.
 */
export function newFirst(shelves: DiscoverShelf[]): DiscoverShelf[] {
  const fresh = shelves.filter(isNew);
  const [first] = fresh;
  if (!first) {
    return shelves;
  }
  const folder = fresh.find((shelf) => shelf.folder)?.folder;
  const longest = Math.max(...fresh.map((shelf) => shelf.items.length));
  const one: DiscoverShelf = {
    ...first,
    services: [...new Set(fresh.flatMap((shelf) => shelf.services))],
    ...(folder ? { folder } : {}),
    items: Array.from({ length: longest }, (_, at) => fresh.flatMap((shelf) => shelf.items[at] ?? [])).flat(),
  };
  return [one, ...shelves.filter((shelf) => !isNew(shelf))];
}

/**
 * What stands at the top today: a new record large, and four more beside it.
 *
 * Records, no playlists: those have a cover somebody drew for a list. Each from another shelf, so the
 * shelf it comes from says why it is there, for as long as there are shelves. The second comes from
 * another service where the page holds one, so the top is not all one front; no artist stands in it
 * twice. The walk is by the day, in steps of seven so the five are not neighbours on one shelf: the
 * same all day, others tomorrow.
 */
export function todaysPicks(shelves: DiscoverShelf[], day: number): Pick[] {
  const all = shelves.flatMap((shelf) => shelf.items.filter((item) => item.coverUrl).map((item) => ({ item, shelf })));
  const records = all.filter(({ item }) => item.kind !== 'playlist');
  const pool = records.length > 0 ? records : all;
  const inTurn = (from: Pick[]): Pick[] => {
    /* A step that divides the number there are would not come past everything. */
    const step = [7, 5, 11, 13].find((one) => from.length % one !== 0) ?? 1;
    return from.map((_, at) => from[(day + at * step) % from.length]!);
  };
  const walk = inTurn(pool);
  const picks: Pick[] = inTurn(pool.filter(({ shelf }) => isNew(shelf))).slice(0, 1);
  while (picks.length < PICKS) {
    const shelvesUsed = new Set(picks.map((pick) => pick.shelf.id));
    const services = new Set(picks.map((pick) => pick.item.service));
    const artists = new Set(picks.map((pick) => pick.item.artist?.trim().toLowerCase()).filter(Boolean));
    const fits = (pick: Pick): boolean =>
      !picks.some((taken) => taken.item.id === pick.item.id) &&
      !(pick.item.artist && artists.has(pick.item.artist.trim().toLowerCase()));
    const fresh = (pick: Pick): boolean => fits(pick) && !shelvesUsed.has(pick.shelf.id);
    const elsewhere = (pick: Pick): boolean => !services.has(pick.item.service);
    const found =
      (picks.length === 1 ? walk.find((pick) => fresh(pick) && elsewhere(pick)) : undefined) ?? walk.find(fresh) ?? walk.find(fits);
    if (!found) {
      break;
    }
    picks.push(found);
  }
  return picks;
}

/** A single's or an EP's name without the word a service adds to it, which the line under says. */
function nameOf(item: ContentItem): { name: string; form: 'ep' | 'single' | null } {
  const found = /^(.*\S)\s+-\s+(Single|EP)$/.exec(item.name);
  return found ? { name: found[1]!, form: found[2] === 'EP' ? 'ep' : 'single' } : { name: item.name, form: null };
}

/** Who made it, or what it is when nobody is named. */
function whoOf(item: ContentItem, form: 'ep' | 'single' | null = null): string {
  const who = item.artist || (item.kind === 'playlist' ? t('discover.playlist') : item.kind === 'artist' ? t('discover.artist') : '');
  return [who, form && t(`discover.${form}`)].filter(Boolean).join(' · ');
}

/** The services a thing is from, as their marks, where the page holds more than one. */
function Marks({ services }: { services: (string | undefined)[] }) {
  const marks = services.map((service) => (service ? sourceMark(service) : null)).filter(Boolean);
  return marks.length > 0 ? <span className="cx-disc-mark">{marks.map((mark, at) => <i key={at}>{mark as ReactNode}</i>)}</span> : null;
}

/**
 * How a pick opens: a record that has a page flies to it from where its sleeve is; one that has
 * none plays.
 */
function opener(item: ContentItem, onOpen: (item: ContentItem) => void, onPlay: (item: ContentItem) => void) {
  return (from: HTMLElement | null): void => {
    if (!item.browsable) {
      onPlay(item);
      return;
    }
    if (from) {
      captureCoverFrom(from);
    }
    onOpen(item);
  };
}

/** The one put forward: its sleeve large, the shelf it is from over its name, and the two things to do. */
function Lead({ pick, marks, onOpen, onPlay }: { pick: Pick; marks: boolean; onOpen: (item: ContentItem) => void; onPlay: (item: ContentItem) => void }) {
  const t = useT();
  const menu = useItemMenu();
  const { item, shelf } = pick;
  const open = opener(item, onOpen, onPlay);
  const { name, form } = nameOf(item);
  /* Large there is room for the name; which edition it is stands small behind it, as with a song. */
  const { main, tags } = splitTitle(name);
  const cover = (): HTMLElement | null => document.querySelector<HTMLElement>('.cx-disc-lead-cov');
  return (
    <div
      className="cx-disc-lead"
      onContextMenu={(event) => {
        if (menu && item.playable) {
          event.preventDefault();
          menu.open(item, { x: event.clientX, y: event.clientY });
        }
      }}
    >
      <button
        type="button"
        className="cx-disc-lead-cov"
        /* Under the dissolve as well: a flight to the record's page takes its picture from here. */
        style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
        data-person={item.kind === 'artist' || undefined}
        aria-label={item.name}
        onClick={(event) => open(event.currentTarget)}
      >
        <Crossfade artKey={item.id} cover={largeItemCoverCss(item.coverUrl)} ms={520} render={(slot) => <span className="cx-listen-art" style={{ backgroundImage: slot.cover }} />} />
        <Motion key={item.id} src={item.animatedCoverUrl} />
      </button>
      <span className="cx-disc-lead-txt" key={item.id}>
        <span className="cx-home-lbl mono cx-disc-why">
          {shelf.name}
          {marks && <Marks services={[item.service]} />}
        </span>
        <button type="button" className="disp cx-disc-lead-name" data-size={sizeOf(main)} onClick={() => open(cover())}>
          {/* The lines are counted on a span: Safari does not count them on a button. */}
          <span>
            {main}
            {tags.length > 0 && <span className="cx-edition"> {tags.join(' · ')}</span>}
          </span>
        </button>
        <span className="cx-disc-lead-who">{whoOf(item, form)}</span>
        <span className="cx-disc-lead-acts">
          {/* The record page's play, which is the bar's: one figure for play wherever a record is put forward. */}
          {item.playable && (
            <button type="button" className="cx-play-btn" aria-label={t('discover.play')} title={t('discover.play')} onClick={() => onPlay(item)}>
              <ControlGlyph kind="play" />
            </button>
          )}
          {item.browsable && (
            <button type="button" className="cx-first-act" onClick={() => open(cover())}>
              {t('discover.open')}
            </button>
          )}
        </span>
      </span>
    </div>
  );
}

/** The others put forward, as Home lists what was played: sleeve, name, who, and at the right why. */
function Others({ picks, marks, point, onOpen, onPlay }: { picks: Pick[]; marks: boolean; point: Point; onOpen: (item: ContentItem) => void; onPlay: (item: ContentItem) => void }) {
  const t = useT();
  const menu = useItemMenu();
  return (
    <section className="cx-disc-others" aria-label={t('discover.alsoTodayLabel')}>
      <div className="cx-home-sec-head">
        <span className="cx-home-lbl mono">{t('discover.alsoToday')}</span>
      </div>
      <ol className="cx-disc-list" onPointerLeave={point.back}>
        {picks.map(({ item, shelf }) => {
          const open = opener(item, onOpen, onPlay);
          const { name, form } = nameOf(item);
          return (
            <li key={item.id}>
              <button
                type="button"
                className="cx-upnext-item"
                onPointerEnter={(event) => event.pointerType === 'mouse' && point.at({ item, shelf })}
                title={item.browsable ? t('discover.openItem', { name: item.name }) : t('discover.playItem', { name: item.name })}
                onClick={(event) => open(event.currentTarget.querySelector<HTMLElement>('.cx-upnext-art'))}
                onContextMenu={(event) => {
                  if (menu && item.playable) {
                    event.preventDefault();
                    menu.open(item, { x: event.clientX, y: event.clientY });
                  }
                }}
              >
                <span className="cx-upnext-art" style={{ backgroundImage: itemCoverCss(item.coverUrl) }} aria-hidden="true" />
                <span className="cx-upnext-txt">
                  <span className="cx-upnext-title">{name}</span>
                  <i className="cx-upnext-artist">
                    {whoOf(item, form)}
                    {/* On a phone why stands here: at the right it took the name's room. */}
                    <span className="cx-disc-why-in"> · {shelf.name}</span>
                  </i>
                </span>
                {/* Why, where Home's lists say the room. */}
                <span className="cx-disc-from mono">
                  <span>{shelf.name}</span>
                  {marks && <Marks services={[item.service]} />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The shelf open under the top, for as long as the app is: a record opened from it leads back to it, and the
    next visit begins with what is new again. */
let heldShelf: string | null = null;

/**
 * The shelves: their names as words on one line, which runs on sideways when there are more than
 * fit, and the one chosen as a row of sleeves under it. Choosing another turns the row where it
 * is, as Home's two lists do; the rest of a shelf is behind its `all`.
 */
function Shelves({
  shelves,
  marks,
  point,
  returning,
  onOpen,
  onPlay,
  onOpenFolder,
}: {
  shelves: DiscoverShelf[];
  marks: boolean;
  point: Point;
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenFolder: (shelf: DiscoverShelf) => void;
}) {
  const t = useT();
  const [held, setHeld] = useState(heldShelf);
  /* The lit stretch under the open word, as Home's lists have it: one, moving to the word chosen. */
  const words = useRef<HTMLSpanElement>(null);
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null);
  /* The record just come back from opens its own shelf, so its sleeve has a place to land. */
  const back = returning ? shelves.find((shelf) => shelf.items.slice(0, ROW).some((item) => item.id === returning)) : undefined;
  const shelf = back ?? shelves.find((one) => one.id === held) ?? shelves[0];
  useLayoutEffect(() => {
    const on = words.current?.querySelector<HTMLElement>('.cx-disc-word[data-on]');
    setLit(on ? { x: on.offsetLeft, w: on.offsetWidth } : null);
  }, [shelf?.id, shelves.length]);
  if (!shelf) {
    return null;
  }
  const pick = (id: string): void => {
    heldShelf = id;
    setHeld(id);
  };
  return (
    <section className="cx-disc-shelves">
      <div className="cx-disc-shelves-head">
        {/* The shelves are chosen as Home's lists are; whose the open one
            is said once, at the right, not before every name. */}
        <span className="cx-disc-words" role="tablist" aria-label={t('discover.shelves')} ref={words}>
          {shelves.map((one) => (
            <button type="button" role="tab" key={one.id} className="cx-home-lbl mono cx-disc-word" data-on={one.id === shelf.id || undefined} aria-selected={one.id === shelf.id} onClick={() => pick(one.id)}>
              {one.name}
            </button>
          ))}
          {lit && <i className="cx-home-lately-lit" aria-hidden="true" style={{ '--x': `${lit.x}px`, '--w': `${lit.w}px` } as React.CSSProperties} />}
        </span>
        {marks && <Marks services={shelf.services} />}
        {shelf.folder && (
          <button type="button" className="cx-home-lbl mono" data-act onClick={() => onOpenFolder(shelf)}>
            {t('discover.all')}
          </button>
        )}
      </div>
      <div className="cx-disc-row" key={shelf.id} role="tabpanel" onPointerLeave={point.back}>
        {shelf.items.slice(0, ROW).map((item, index) => (
          <div className="cx-disc-cell" key={item.id} onPointerEnter={(event) => event.pointerType === 'mouse' && item.coverUrl && point.at({ item, shelf })}>
          <Tile
            item={item}
            index={index}
            anchor={item.id === returning}
            // Only the record two services both put here: see `marksOf` in `Catalogue`.
            badge={item.versions ? [...new Set(item.versions.map((version) => version.service))] : undefined}
            onOpen={() => onOpen(item)}
            onPlay={() => onPlay(item)}
          />
          </div>
        ))}
      </div>
    </section>
  );
}

/** What is pointed at, brought forward after a moment and let go of after another. */
type Point = { at: (pick: Pick) => void; back: () => void };

function usePoint(): [Pick | null, Point] {
  const [pointed, setPointed] = useState<Pick | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const after = (ms: number, next: Pick | null): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPointed(next), ms);
  };
  return [pointed, { at: (pick) => after(REST_MS, pick), back: () => after(BACK_MS, null) }];
}

export function DiscoverSheet({
  shelves: put,
  loading,
  names,
  returning,
  onOpen,
  onPlay,
  onOpenFolder,
}: {
  shelves: DiscoverShelf[];
  loading: boolean;
  /**
   * The services by name, when a shelf should say whose it is — which is when the page holds
   * more than one. Under one service every shelf would say the same.
   */
  names: Map<string, string> | null;
  /** The record just come back from: its sleeve lands on its tile. */
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenFolder: (shelf: DiscoverShelf) => void;
}) {
  const shelves = useMemo(() => newFirst(put), [put]);
  const [pointed, point] = usePoint();
  const [today, ...others] = loading ? [] : todaysPicks(shelves, DAY);
  const lead = pointed ?? today;
  const light = itemCoverCss(lead?.item.coverUrl);
  useLight(lead && light ? { key: `discover|${lead.item.id}`, cover: light } : null);
  if (loading) {
    return <Waiting />;
  }
  const marks = names !== null;
  return (
    <div className="cx-disc">
      {lead && (
        <div className="cx-disc-top">
          <Lead pick={lead} marks={marks} onOpen={onOpen} onPlay={onPlay} />
          {others.length > 0 && <Others picks={others} marks={marks} point={point} onOpen={onOpen} onPlay={onPlay} />}
        </div>
      )}
      <Shelves shelves={shelves} marks={marks} point={point} returning={returning} onOpen={onOpen} onPlay={onPlay} onOpenFolder={onOpenFolder} />
    </div>
  );
}
