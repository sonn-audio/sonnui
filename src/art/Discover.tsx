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
 * fronts and makes one page of them — which shelves there are, in what order, what two services
 * share — so nothing is composed here but which records stand at the top (`todaysPicks`).
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ContentItem, DiscoverShelf } from '@/api/content';
import { DAY, Tile, Waiting } from '@/art/Browse';
import { itemCoverCss } from '@/art/cover';
import { ControlGlyph } from '@/art/glyphs';
import { useItemMenu } from '@/art/ItemMenu';
import { Motion } from '@/art/Motion';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { captureCoverFrom } from '@/shell/coverMorph';
import { t, useT } from '@/i18n';
import { splitTitle } from '@/lib/title';

type Pick = { item: ContentItem; shelf: DiscoverShelf };

/** How many stand at the top: one large and four beside it. */
const PICKS = 5;

/** The most sleeves the chosen shelf shows; as many as fit the row are drawn, the rest is behind its `all`. */
const ROW = 12;

/**
 * What stands at the top today: five things from five shelves.
 *
 * Each from another shelf, so the shelf it comes from says why it is there. The second comes from
 * another service where the page holds one, so the top is not all one front; no artist stands in it
 * twice. The walk is by the day, in steps of seven so the five are not neighbours on one shelf: the
 * same all day, others tomorrow.
 */
export function todaysPicks(shelves: DiscoverShelf[], day: number): Pick[] {
  const pool = shelves.flatMap((shelf) =>
    shelf.items.filter((item) => item.coverUrl).map((item) => ({ item, shelf })),
  );
  if (pool.length === 0) {
    return [];
  }
  const walk = pool.map((_, step) => pool[(day + step * 7) % pool.length]!);
  const picks: Pick[] = [];
  for (let at = 0; at < PICKS; at += 1) {
    const shelvesUsed = new Set(picks.map((pick) => pick.shelf.id));
    const services = new Set(picks.map((pick) => pick.item.service));
    const artists = new Set(picks.map((pick) => pick.item.artist?.trim().toLowerCase()).filter(Boolean));
    const fits = (pick: Pick): boolean =>
      !shelvesUsed.has(pick.shelf.id) &&
      !picks.some((taken) => taken.item.id === pick.item.id) &&
      !(pick.item.artist && artists.has(pick.item.artist.trim().toLowerCase()));
    const elsewhere = (pick: Pick): boolean => !services.has(pick.item.service);
    const found = (at === 1 ? walk.find((pick) => fits(pick) && elsewhere(pick)) : undefined) ?? walk.find(fits);
    if (found) {
      picks.push(found);
    }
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
        style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
        data-person={item.kind === 'artist' || undefined}
        aria-label={item.name}
        onClick={(event) => open(event.currentTarget)}
      >
        <Motion src={item.animatedCoverUrl} />
      </button>
      <span className="cx-disc-lead-txt">
        <span className="cx-home-lbl mono cx-disc-why">
          {shelf.name}
          {marks && <Marks services={[item.service]} />}
        </span>
        <button type="button" className="disp cx-disc-lead-name" onClick={() => open(cover())}>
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
function Others({ picks, marks, onOpen, onPlay }: { picks: Pick[]; marks: boolean; onOpen: (item: ContentItem) => void; onPlay: (item: ContentItem) => void }) {
  const t = useT();
  const menu = useItemMenu();
  return (
    <section className="cx-disc-others" aria-label={t('discover.alsoTodayLabel')}>
      <div className="cx-home-sec-head">
        <span className="cx-home-lbl mono">{t('discover.alsoToday')}</span>
      </div>
      <ol className="cx-disc-list">
        {picks.map(({ item, shelf }) => {
          const open = opener(item, onOpen, onPlay);
          const { name, form } = nameOf(item);
          return (
            <li key={item.id}>
              <button
                type="button"
                className="cx-upnext-item"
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
                {/* Why, where Home's lists say the room: in the same small capitals. */}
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

/** The shelf open under the top, remembered as a reader leaves it. */
const SHELF_KEY = 'sonn.player.discoverShelf';

function heldShelf(): string | null {
  try {
    return localStorage.getItem(SHELF_KEY);
  } catch {
    return null;
  }
}

/**
 * The shelves: their names as words on one line, which runs on sideways when there are more than
 * fit, and the one chosen as a row of sleeves under it. Choosing another turns the row where it
 * is, as Home's two lists do; the rest of a shelf is behind its `all`.
 */
function Shelves({
  shelves,
  marks,
  returning,
  onOpen,
  onPlay,
  onOpenFolder,
}: {
  shelves: DiscoverShelf[];
  marks: boolean;
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
  onOpenFolder: (shelf: DiscoverShelf) => void;
}) {
  const t = useT();
  const [held, setHeld] = useState<string | null>(heldShelf);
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
    setHeld(id);
    try {
      localStorage.setItem(SHELF_KEY, id);
    } catch {
      /* Not remembered, then; it still turns. */
    }
  };
  return (
    <section className="cx-disc-shelves">
      <div className="cx-disc-shelves-head">
        {/* The shelves' names in Home's small capitals, as its lists are chosen; whose the open one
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
      <div className="cx-disc-row" key={shelf.id} role="tabpanel">
        {shelf.items.slice(0, ROW).map((item, index) => (
          <Tile
            key={item.id}
            item={item}
            index={index}
            anchor={item.id === returning}
            // Only the record two services both put here: see `marksOf` in `Catalogue`.
            badge={item.versions ? [...new Set(item.versions.map((version) => version.service))] : undefined}
            onOpen={() => onOpen(item)}
            onPlay={() => onPlay(item)}
          />
        ))}
      </div>
    </section>
  );
}

export function DiscoverSheet({
  shelves,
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
  if (loading) {
    return <Waiting />;
  }
  const picks = todaysPicks(shelves, DAY);
  const marks = names !== null;
  const [lead, ...others] = picks;
  return (
    <div className="cx-disc">
      {lead && (
        <div className="cx-disc-top">
          <Lead pick={lead} marks={marks} onOpen={onOpen} onPlay={onPlay} />
          {others.length > 0 && <Others picks={others} marks={marks} onOpen={onOpen} onPlay={onPlay} />}
        </div>
      )}
      <Shelves shelves={shelves} marks={marks} returning={returning} onOpen={onOpen} onPlay={onPlay} onOpenFolder={onOpenFolder} />
    </div>
  );
}
