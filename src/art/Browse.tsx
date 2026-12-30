/**
 * Browsing, in the art face: big artwork on black, and as little furniture as the job allows.
 *
 * The same `/browse` tree the technical player walks, presented on the opposite principle. There is
 * no breadcrumb trail, no service badges, no kind labels and no "24 items" counts — one back link,
 * one title, and the covers. What a row *is* still comes off the item (`browsable` / `playable`,
 * never `kind`), because that is what makes one tile component correct for an album, an artist, a
 * category and a station at once.
 *
 * The front of it is not a listing at all: it is the house's own collection, by kind and across
 * services, and lives in `Catalogue`. Everything opened from there, and every service's own front,
 * is one of four presentations, chosen by what the listing actually contains rather than by where
 * you are:
 *
 *  - **Doors** when nothing has a picture and everything opens (a service root, a share, a folder of
 *    folders): a table of contents, with four sleeves from inside each one as the evidence.
 *  - **Shelves** when the server sent `sections` (Apple Music's home, a curated root) — and for a
 *    search, whose buckets *are* sections. A shelf says "here is a selection" where a grid says
 *    "here is everything".
 *  - **Tracks** when the listing is mostly playable non-browsable items: a numbered list under a
 *    header with the container's own artwork, which is what an album is.
 *  - **A grid** otherwise. `auto-fill` with a minimum, so the column count follows the window
 *    instead of a breakpoint.
 *
 * Playing anything hands `item.id` straight to `POST /zones/{id}/play`. The id is opaque and the
 * server resolves it — that is what lets this file contain no knowledge of providers at all.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApi, useServer } from '@/state/ServerContext';
import { useSession } from '@/state/SessionContext';
import { ApiError } from '@/api/client';
import { captureCoverFrom, useCoverAnchor } from '@/shell/coverMorph';
import { flyNameTo, holdForName } from '@/shell/nameMorph';
import { swap } from '@/art/movement';
import { rowKey, useItemMenu, type ListPlace } from '@/art/ItemMenu';
import { useRowDrag, type Landing } from '@/art/Rail';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { Motion } from '@/art/Motion';
import { Crossfade } from '@/art/Crossfade';
import { artKeyOf } from '@/art/artKey';
import { useLeaving } from '@/art/Leaving';
import { Origin, titleStep } from '@/art/Stage';
import { useResolved } from '@/art/useOrigin';
import { ArtistWork, artistLine, useArtistRecords } from '@/art/Artist';
import { LetterIndex, alphabetical } from '@/art/Index';
import { serviceTag } from '@/art/serviceMark';
import { Catalogue, CatalogueKinds } from '@/art/Catalogue';
import { OWN, SERVICES, type Source } from '@/art/FirstMusic';
import { SourceDoor } from '@/art/setup/SourcesSetup';
import { useCatalogue, type CatalogueSort, type CatalogueTab } from '@/art/useCatalogue';
import {
  BackGlyph,
  Bars,
  ChevronGlyph,
  EmptyArtGlyph,
  ForwardGlyph,
  PauseGlyph,
  PlayGlyph,
  GripGlyph,
  QueueGlyph,
  SearchGlyph,
  ShuffleGlyph,
  SpeakerGlyph,
} from '@/art/glyphs';
import { formatTime } from '@/lib/format';
import { mainTitle, splitTitle } from '@/lib/title';
import type { ContentAbout, ContentItem, ContentListing, ContentSection, ContentService, ContentSource } from '@/api/content';
import type { ApiInput, ApiZoneState } from '@/api/types';
import type { Cur } from '@/art/useCur';
import { t, useT } from '@/i18n';

/** A screen you touch has no `/` to press; the hint is for a keyboard. */
const HAS_KEYS = !window.matchMedia('(hover: none)').matches;

/** How many children to ask for. One screenful of tiles and then some. */
const PAGE = 120;

/**
 * A search bucket's name, as a shelf heading.
 *
 * `ContentKind` is an open set — a provider may answer with a kind nobody has heard of — so this is a
 * courtesy, not a mapping: anything missing falls through to the server's own word for it, which is
 * better than a lookup that swallows what it does not recognise.
 */
const PLURAL = ['track', 'album', 'artist', 'playlist', 'radio', 'show', 'episode', 'category', 'folder'] as const;

function pluralOf(kind: string): string {
  const known = PLURAL.find((entry) => entry === kind);
  return known ? t(`browse.kinds.${known}`) : kind;
}

export type BrowseNode = {
  id?: string;
  label?: string;
  /** At the front of the catalogue: which of its kinds to open on. */
  tab?: CatalogueTab;
  /** …and in what order, where the kind has more than one. */
  sort?: CatalogueSort;
  /**
   * What the tile that opened this already knew about it.
   *
   * A record's page can open on its sleeve, name and artist the instant it is pressed and let the tracks
   * arrive after; without this it opened on a skeleton and the sleeve had nothing to fly to for as long as
   * the service took to answer. Absent for a page reached any other way.
   */
  seed?: ContentItem;
  /** What kind of thing was pressed, so the page can wait in the shape of what is coming. */
  kind?: string;
  /**
   * Asked for by the search key: stand in the search field. A new number each time it is asked,
   * so asking again from three records deep goes there again.
   */
  find?: number;
};

/**
 * Container rows with no picture of their own, few enough to be a table of contents.
 *
 * That is a service root, a share, a folder of folders — the same shape turns up two and three
 * levels down and deserves the same treatment there.
 */
function doorlike(pool: ContentItem[]): boolean {
  return pool.length > 0 && pool.length <= 12 && pool.every((item) => item.browsable && !item.coverUrl);
}

/**
 * How long the page waits for the doors' peeks before composing without the stragglers.
 *
 * The peeks are what decide which doors open out into shelves and what the billboard has to pick
 * from, and those decisions have to be made *before* the page paints — a door that turns into a
 * shelf after render is the exact composition-shift this file spends its comments fighting. The
 * local library answers in milliseconds; a slow provider misses the window and its door simply
 * stays a door for this visit, upgrading on the next one from the module cache.
 */
const PEEK_WAIT_MS = 800;

/** From this many sleeves behind it, a door opens out into a shelf. */
const SHELF_MIN_ART = 4;

/** Today, as a number — the billboard walks its pool by the day. */
export const DAY = Math.floor(Date.now() / 86_400_000);

/**
 * What is behind a door, so the door can show it — and so the page can be composed from it.
 *
 * A service root, a share, a folder of folders — these arrive with a name and nothing else, and the grid
 * drew each as an empty grey square with a speaker glyph in it. Three of those was the first screen of
 * browsing on a phone, which is a poor advertisement for a player whose whole argument is the artwork.
 *
 * So each door asks what is inside it. One extra request per door, once per session — the cache is
 * module-level and keyed by the opaque id, so walking back out to the root and in again costs nothing,
 * and a failure resolves to an empty list rather than rejecting: a door with no music behind it is
 * still a door.
 *
 * The peek keeps the *items*, not just their pictures, because two different presentations are built
 * from it: a door's fan of sleeves, and — where a door's children carry artwork — the door opened out
 * into a whole shelf of them (see `composed` in `Browse`). A shelf needs real items to open and play.
 */
type Peek = { items: ContentItem[] };

/**
 * The story behind a container, once per id per session — misses included, for the same reason
 * `peek` remembers its own: a 404 asked once is the route's ordinary answer, asked on every visit
 * it is polling for a feature the server has said it does not have.
 */
const abouts = new Map<string, Promise<ContentAbout | null>>();

function aboutOf(content: ContentSource, id: string): Promise<ContentAbout | null> {
  let hit = abouts.get(id);
  if (!hit) {
    hit = content.about(id).catch(() => null);
    abouts.set(id, hit);
  }
  return hit;
}

/**
 * The prose, clamped to a glance and opened by a word.
 *
 * A biography on a browse page is context, not content — four lines say who this is, and the rest
 * is there for the person who asks. `more` only appears when there is genuinely more (the clamp is
 * by character count rather than measured overflow, which is approximate and fails politely: a
 * borderline text simply opens to nearly what it already showed). The attribution is not optional
 * dressing: prose from a cloud source arrives with a licence, and the name is the price.
 */
const ABOUT_CLAMP = 280;

function About({ about }: { about: ContentAbout }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const text = about.description?.trim() ?? '';
  if (!text) {
    return null;
  }
  const long = text.length > ABOUT_CLAMP;
  return (
    <div className="cx-about">
      <p className="cx-about-text" data-open={open || !long || undefined}>
        {text}
      </p>
      <span className="cx-about-foot mono">
        {long && (
          <button type="button" onClick={() => setOpen((value) => !value)}>
            {open ? t('browse.about.less') : t('browse.about.more')}
          </button>
        )}
        {about.source?.name && <i className="cx-about-src">{about.source.name}</i>}
      </span>
    </div>
  );
}

const NOTHING: Peek = { items: [] };

/** How many children a peek keeps — one shelf's worth. */
const PEEK_LIMIT = 12;

const peeked = new Map<string, Promise<Peek>>();

function peek(content: ContentSource, id: string): Promise<Peek> {
  let hit = peeked.get(id);
  if (!hit) {
    hit = content
      .browse(id, 0, PEEK_LIMIT)
      .then((listing) => ({
        items: [
          ...(listing.sections ?? []).flatMap((section) => section.items),
          ...listing.items,
        ].slice(0, PEEK_LIMIT),
      }))
      .catch(() => NOTHING);
    peeked.set(id, hit);
  }
  return hit;
}


/**
 * The billboard: one record, put forward, at the top of a home-like page.
 *
 * A page of doors or shelves is a table of contents, and a table of contents sells nothing — every
 * album in the house is the same 150px square. This is the counter-move, taken from what a record
 * shop does with its window: *one* sleeve large, on a wall of its own light, with its name at
 * display size. Not curation (the server has no editor) but rotation: the pick walks the pool by
 * the day, so the window is dressed differently tomorrow and identical on every visit today.
 *
 * The wall is the sleeve itself, blurred past recognition and darkened until the page is still
 * black — the same argument as the stage's bloom: no palette guessed, the record's own light at the
 * record's own distribution. It fades into the page at the bottom because that is how every canvas
 * in this face ends (the phone player's `doek`, the detail hero on a phone): in the page, not on
 * an edge.
 */
export function Billboard({
  item,
  from,
  onOpen,
  onPlay,
}: {
  item: ContentItem;
  /** Where the pick came from — a door's or section's name, as provenance in the kicker. */
  from: string;
  onOpen: () => void;
  onPlay: () => void;
}) {
  const t = useT();
  const open = item.browsable ? onOpen : onPlay;
  return (
    <section className="cx-bill">
      <button
        type="button"
        className="cx-bill-cover"
        style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
        onClick={open}
        aria-label={item.name}
        data-person={item.kind === 'artist' || undefined}
      >
        <Motion src={item.animatedCoverUrl} />
      </button>

      <span className="cx-bill-meta">
        <span className="mono cx-bill-kicker">
          {t('browse.billboard.today')}
          {from && <i className="cx-bill-from">{from}</i>}
        </span>
        <button type="button" className="disp cx-bill-title" onClick={open}>
          {item.name}
        </button>
        {item.artist && <span className="cx-bill-sub">{item.artist}</span>}

        <span className="cx-bill-actions">
          {item.playable && (
            <button type="button" className="cx-play-btn" aria-label={t('browse.play')} title={t('browse.play')} onClick={onPlay}>
              <PlayGlyph size={16} />
            </button>
          )}
          {item.browsable && (
            <button type="button" className="mono cx-bill-open" onClick={onOpen}>
              {t('browse.billboard.open')}
            </button>
          )}
        </span>
      </span>
    </section>
  );
}

/**
 * A tile: artwork, name, one line under it. The whole thing opens; the chip plays.
 *
 * `index` is only there to stagger the arrival — a grid of forty covers that all appear on the same
 * frame lands like a page refresh, and the same forty arriving over a fifth of a second reads as a shelf
 * being filled. Capped in CSS so the fortieth is not a second late.
 */
/**
 * A name without the shelf's own name in front of it.
 *
 * A provider that names every stream `Radio Paradise - Rock Mix` is right to, on its own; under a
 * heading that already says `Radio Paradise` it is the same word five times in a row. The prefix is
 * only dropped when something is left, so a tile is never blank.
 */
/**
 * A person's initials — one letter per name, two at most.
 *
 * The little words are skipped, so `Asaf Avidan and the Mojos` is `AA` rather than `AA` padded out
 * with a conjunction, and a single name keeps its one letter rather than being doubled into a
 * monogram nobody uses.
 */
const SMALL = new Set(['and', 'the', 'of', 'de', 'van', 'der', 'y', '&', 'a', 'los', 'las', 'le', 'la']);

function initials(name: string): string {
  const words = name
    .split(/[\s.]+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((word) => word.length > 0 && !SMALL.has(word.toLowerCase()));
  return words
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
}

function shortName(name: string, under: string | undefined): string {
  if (!under) {
    return name;
  }
  const rest = name.replace(new RegExp(`^${under.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-–—:·]\\s*`, 'i'), '');
  return rest.trim() || name;
}

/** `AM · SP` — the services a row is held in, each in its capitals. */
function serviceMarks(badge: string | string[] | undefined): string {
  return (Array.isArray(badge) ? badge : badge ? [badge] : [])
    .map((service) => serviceTag(service.split(':')[0] ?? service))
    .join(' · ');
}

/*
 * Exported for the artist page, which is built from the same two pieces as every other listing — a
 * sleeve on a shelf and a row in a list. See `Artist`. The import runs the other way as well, which
 * is safe because neither module touches the other while it is being evaluated: these are components,
 * looked up when something renders.
 */
export function Tile({
  item,
  index = 0,
  under,
  anchor = false,
  badge,
  onOpen,
  onPlay,
}: {
  item: ContentItem;
  index?: number;
  /** The shelf this tile stands on, so its name need not repeat it. */
  under?: string | undefined;
  /** This is the record we just came back from: its sleeve lands here. See `coverMorph`. */
  anchor?: boolean;
  /**
   * The services this is held in, as their capitals under the sleeve. Only where services stand
   * side by side — a search across all of them, the catalogue — and never inside one, where the
   * page already says whose it is.
   */
  badge?: string | string[] | undefined;
  onOpen: () => void;
  onPlay: () => void;
}) {
  const t = useT();
  const [hovered, setHovered] = useState(false);
  const landing = useCoverAnchor();
  const menu = useItemMenu();
  /*
   * What a tile says under its name, when that is a different fact.
   *
   * An artist's tile carries the artist's name in both fields, so a page of people read `Adele /
   * Adele`, `AC/DC / AC/DC`, twenty-four times down a grid. A line that repeats the line above it is
   * not a second fact, and neither is the name of the shelf the tile is standing on.
   */
  const said = item.artist || item.album;
  const sub =
    said &&
    said.trim().toLowerCase() !== item.name.trim().toLowerCase() &&
    said.trim().toLowerCase() !== under?.trim().toLowerCase()
      ? said
      : undefined;
  const marks = serviceMarks(badge);

  return (
    <div
      className="cx-tile"
      // Round for a person, square for a record — presentation only, on an open kind set: anything
      // unrecognised stays square, which is never wrong.
      data-person={item.kind === 'artist' || undefined}
      // The glow under the lift reads the cover from here — see `.cx-tile::after` for why it cannot read
      // it from the element that actually paints it.
      style={{ '--tile-art': itemCoverCss(item.coverUrl), '--i': index } as React.CSSProperties}
      onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      /* What a row's button opens, for a sleeve: there is no room on it for a button of its own. */
      onContextMenu={(event) => {
        if (menu && item.playable) {
          event.preventDefault();
          menu.open(item, { x: event.clientX, y: event.clientY });
        }
      }}
    >
      <button
        type="button"
        className="cx-tile-cov"
        style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
        /* Opening a record: the sleeve is measured here, before the page changes, and lands on the
           detail page's cover — one object moving, not two pages swapping. */
        onClick={(event) => {
          if (item.browsable) {
            captureCoverFrom(event.currentTarget);
            onOpen();
          } else {
            onPlay();
          }
        }}
        aria-label={item.name}
        {...(anchor ? landing : {})}
      >
        {!item.coverUrl &&
          (item.kind === 'artist' ? (
            /* A person with no photograph is still a person. Their initials in the display face say
               who the empty circle is for; a speaker glyph says the file is missing, which is a fact
               about us and not about them. */
            <span className="disp cx-tile-initials" aria-hidden="true">
              {initials(item.name)}
            </span>
          ) : (
            <EmptyArtGlyph size={26} className="cx-tile-empty" />
          ))}
        {/* Only the tile being pointed at, so a shelf of thirty does not open thirty streams. */}
        <Motion src={item.animatedCoverUrl} active={hovered} />
        <span className="cx-tile-ov" />
        {item.playable && (
          <span
            className="cx-tile-chip"
            role="button"
            tabIndex={-1}
            title={t('browse.playItem', { name: item.name })}
            onClick={(event) => {
              // The cover opens, the chip plays. Without this the chip would do both.
              event.stopPropagation();
              onPlay();
            }}
          >
            <PlayGlyph size={13} />
          </span>
        )}
      </button>
      <span className="cx-tile-title">{shortName(item.name, under)}</span>
      {marks ? (
        /* Under the sleeve, not on it: the sleeve is the record's, and the only colour here. */
        <span className="cx-tile-sub" data-marked>
          <span className="cx-tile-by">{sub}</span>
          <span className="cx-svc mono" aria-label={t('browse.heldIn', { services: marks })}>
            {marks}
          </span>
        </span>
      ) : (
        sub && <span className="cx-tile-sub">{sub}</span>
      )}
    </div>
  );
}

/** Songs a search shows before "all N" — see the sections loop. */
const SONGS_FIRST = 10;

/** The same recording, as a catalogue names it twice: the title and the artist, lower-cased, an edition in brackets aside. */
function recordingKey(item: ContentItem): string {
  const clean = (text: string) =>
    text
      .toLowerCase()
      .replace(/\s*[([-].*$/, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  return `${clean(item.name)}|${clean(item.artist ?? '')}`;
}

/** One row per recording, in the order the first of each arrived; the rest wait under it. */
function foldEditions(items: ContentItem[]): { lead: ContentItem; others: ContentItem[] }[] {
  const groups = new Map<string, { lead: ContentItem; others: ContentItem[] }>();
  for (const item of items) {
    const key = recordingKey(item);
    const group = groups.get(key);
    if (group) group.others.push(item);
    else groups.set(key, { lead: item, others: [] });
  }
  return [...groups.values()];
}

type Refusal = { service: string; reason: string };

/** The server's `502 service-unavailable`, read off the error; anything else is not a refusal. */
function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ApiError) || error.code !== 'service-unavailable') {
    return null;
  }
  const service = typeof error.details.service === 'string' ? error.details.service : '';
  const reason = typeof error.details.reason === 'string' ? error.details.reason : 'error';
  return { service, reason };
}

/** The source a service id belongs to (`applemusic@bridge-…`, `spotify`), for its panel. */
function sourceOf(service: string): Source | null {
  const head = service.split('@')[0] ?? '';
  return [...SERVICES, ...OWN].find(({ id }) => id === head)?.id ?? null;
}

/**
 * A page with nothing on it, said in a sentence.
 *
 * Three different things used to be the same ten letters of mono: a folder with nothing in it, a
 * search that matched nothing, and a service that would not answer. The third is the one that
 * matters — a Spotify account whose token has died browses as a library with nothing saved in it,
 * and "nothing here" over four hundred records sends a person to the wrong place. Each gets its own
 * sentence now, the refusal gets the reason and the two doors out of it: ask again, or, for an
 * admin, the service's own panel, where the account is signed in.
 */
function Empty({
  query,
  name,
  refused,
  serviceName,
  onRetry,
  onMend,
}: {
  query: string;
  name: string | null;
  refused: Refusal | null;
  serviceName: (id: string) => string;
  onRetry: () => void;
  /** An admin's way to the account, in the service's own panel; none for anyone else. */
  onMend?: (() => void) | undefined;
}) {
  const t = useT();
  if (refused) {
    const who = refused.service ? serviceName(refused.service) : t('browse.empty.theService');
    const why =
      refused.reason === 'auth'
        ? t(onMend ? 'browse.empty.authAdmin' : 'browse.empty.auth', { who })
        : refused.reason === 'denied'
          ? t(onMend ? 'browse.empty.deniedAdmin' : 'browse.empty.denied', { who })
          : refused.reason === 'rate-limited'
            ? t('browse.empty.rateLimited', { who })
            : refused.reason === 'unreachable'
              ? t('browse.empty.unreachable', { who })
              : t('browse.empty.error', { who });
    return (
      <div className="cx-empty" data-refused>
        <p className="disp cx-empty-head">{t('browse.empty.didNotAnswer', { who })}</p>
        <p className="cx-empty-note">{why}</p>
        <div className="cx-empty-acts">
          <button type="button" className="cx-empty-act mono" onClick={onRetry}>
            {t('browse.empty.tryAgain')}
          </button>
          {onMend && (refused.reason === 'auth' || refused.reason === 'denied') && (
            <button type="button" className="cx-empty-act mono" onClick={onMend}>
              {refused.reason === 'auth' ? t('browse.empty.signInAgain') : t('browse.empty.theAccount')}
              <ForwardGlyph size={12} />
            </button>
          )}
        </div>
      </div>
    );
  }
  if (query) {
    return (
      <div className="cx-empty">
        <p className="disp cx-empty-head">{t('browse.empty.nothingFor', { query })}</p>
        <p className="cx-empty-note">{t('browse.empty.tryFewer')}</p>
      </div>
    );
  }
  return (
    <div className="cx-empty">
      <p className="disp cx-empty-head">{name ? t('browse.empty.nothingIn', { name }) : t('browse.empty.nothingHere')}</p>
      <p className="cx-empty-note">{t('browse.empty.showsUp')}</p>
    </div>
  );
}

/**
 * What a listing looks like before it arrives.
 *
 * Apple Music's home takes about three seconds to answer, and what filled that time was the word
 * `loading…` set in 10px mono on an otherwise empty black page — three seconds of nothing, on the screen
 * whose entire argument is that browsing should be a pleasure. A grid of empty sleeves says the same
 * thing without saying anything: it shows the shape of what is coming, and the page does not jump when
 * it does.
 *
 * Deliberately not a spinner. A spinner claims that something is happening; this claims what will be
 * there, which is the more useful of the two and the only one that holds the composition still.
 */
/** How many rows of a record arrive one after the other; the rest come with the last of them. */
const ARRIVING = 14;

/** How long each waiting row's title is, so eight of them do not read as a table. */
const WAITING_ROWS = [46, 62, 38, 54, 70, 42, 58, 34];

/**
 * The same, for a record: a record is a list of tracks, and what is coming is rows.
 *
 * It waited as twelve empty sleeves, the shape of a shelf, beside the one sleeve that was already
 * there — and then became a list. Built from the row's own boxes, so a waiting row is as tall as
 * the row that replaces it at every width. A playlist's rows wait with the small sleeve they will
 * wear; an album's wait with the space its numbers take.
 */
function WaitingRows({ sleeves }: { sleeves: boolean }) {
  return (
    <div className="cx-trows" data-waiting="" aria-hidden="true">
      {WAITING_ROWS.map((width, index) => (
        <div
          className="cx-trow cx-trow-ghost"
          key={index}
          data-thumb={sleeves || undefined}
          style={{ '--i': index, '--w': `${width}%` } as React.CSSProperties}
        >
          <div className="cx-trow-main">
            {sleeves ? <span className="cx-tthumb" /> : <span className="cx-tidx" />}
            <span className="cx-tmeta">
              <span className="cx-ghost-line" />
              {sleeves && <span className="cx-ghost-line cx-ghost-line-short" />}
            </span>
          </div>
          <span className="cx-tdur" />
        </div>
      ))}
    </div>
  );
}

export function Waiting() {
  return (
    <div className="cx-grid" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <div className="cx-ghost" key={index} style={{ '--i': index } as React.CSSProperties}>
          <span className="cx-ghost-cov" />
          <span className="cx-ghost-line" />
          <span className="cx-ghost-line cx-ghost-line-short" />
        </div>
      ))}
    </div>
  );
}

/**
 * One track row, in a listing that is a record rather than a shelf.
 *
 * Set like the back of a sleeve: a number, a title, a time hanging on the right margin, and no rule
 * between them. It had a hairline under every row, which turns a running order into a table — fourteen
 * horizontal lines competing with the one vertical edge the page is built on. Rhythm comes from the
 * leading instead, and the row you are pointing at is the one with a background.
 *
 * `playing` swaps the number for the moving bars. It is matched by title rather than by id because the
 * queue's ids and the catalogue's ids are different namespaces for the same recording — see `nowPlaying`.
 */
export function TrackRow({
  item,
  index,
  playing,
  paused,
  albumArtist,
  sub,
  thumb = false,
  badge,
  note,
  noteName,
  noteOpen = false,
  onNote,
  edition = false,
  place,
  onGrip,
  dragging = false,
  over,
  onPlay,
}: {
  item: ContentItem;
  index: number;
  playing?: boolean;
  paused?: boolean;
  /** A word after the row — `4 versions` — that opens what it counts. */
  note?: string | undefined;
  /** What the note says in full, where a narrow row only has room for its figure. */
  noteName?: string | undefined;
  noteOpen?: boolean;
  onNote?: (() => void) | undefined;
  /** One of a recording's other editions, listed under the one that stands for them. */
  edition?: boolean;
  /** The services it is held in, after the title — the same rule as `Tile`'s `badge`. */
  badge?: string | string[] | undefined;
  /** The record's own artist: a track by the same one does not say so again under its title. */
  albumArtist?: string | undefined;
  /** Said instead of the artist, where the artist is not the useful half — an artist's own page
      already carries their name in 120px type, and what the row is missing there is the record. */
  sub?: string | undefined;
  /** Draw the sleeve instead of the number — for a row that is not one of its record's tracks. */
  thumb?: boolean;
  /** Where the row stands on a list of the house, when it is on one: the menu can take it off. */
  place?: ListPlace | undefined;
  /** Picks the row up, on a list whose order is the person's to set: `useRowDrag`. */
  onGrip?: ((event: React.PointerEvent) => void) | undefined;
  dragging?: boolean;
  over?: Landing | undefined;
  onPlay: () => void;
}) {
  const t = useT();
  const menu = useItemMenu();
  const more = useRef<HTMLButtonElement>(null);
  const sameArtist =
    Boolean(item.artist && albumArtist) && item.artist!.trim().toLowerCase() === albumArtist!.trim().toLowerCase();
  return (
    <div
      className="cx-trow"
      data-playing={playing || undefined}
      data-thumb={thumb || undefined}
      data-edition={edition || undefined}
      /* The row its menu is open for stays lit, and keeps its button. */
      data-menu={(menu && menu.openFor === rowKey(item.id, place)) || undefined}
      /* A row that can be carried is known by where it stands: the list's own way of naming it. */
      data-qid={onGrip && place ? String(place.position) : undefined}
      data-dragging={dragging || undefined}
      data-over={over}
      /* Where it stands in its list, for a list that arrives row after row; past the first
         screenful they come together. */
      /* `--long`: how much of ten minutes it lasts, which the catalogue's songs draw as their line. */
      style={{ '--n': Math.min(index, ARRIVING), '--long': Math.min(1, (item.duration ?? 0) / 600) } as React.CSSProperties}
      onContextMenu={(event) => {
        if (menu && more.current) {
          event.preventDefault();
          menu.open(item, more.current, place);
        }
      }}
    >
      <button type="button" className="cx-trow-main" onClick={onPlay}>
        {thumb && <span className="cx-tthumb" style={{ backgroundImage: itemCoverCss(item.coverUrl) }} aria-hidden="true" />}
        <span className="cx-tidx mono">{playing ? <Bars still={paused} /> : index + 1}</span>
        <span className="cx-tmeta">
          <span className="cx-ttitle">
            {item.name}
            {badge && (
              <i className="cx-svc cx-trow-svc mono" aria-hidden="true">
                {serviceMarks(badge)}
              </i>
            )}
          </span>
          {sub ? (
            <span className="cx-tartist">{sub}</span>
          ) : (
            item.artist && !sameArtist && <span className="cx-tartist">{item.artist}</span>
          )}
        </span>
      </button>
      {note && (
        <button type="button" className="cx-tnote mono" aria-label={noteName} onClick={onNote} data-open={noteOpen || undefined}>
          {note}
          <ChevronGlyph size={11} />
        </button>
      )}
      {menu && (
        <button
          type="button"
          className="cx-tact"
          ref={more}
          aria-haspopup="menu"
          title={t('browse.rowMenu')}
          onClick={(event) => menu.open(item, event.currentTarget, place)}
        >
          <QueueGlyph size={15} />
        </button>
      )}
      <span className="cx-tdur mono">{item.duration ? formatTime(item.duration) : null}</span>
      {onGrip && (
        <span className="cx-qgrip" onPointerDown={onGrip} role="presentation" title={t('browse.dragToReorder')}>
          <GripGlyph size={16} />
        </span>
      )}
    </div>
  );
}

/**
 * Play it, or shuffle it.
 *
 * Text, not pills. They were a filled capsule and a hairline capsule — the only two boxed things in a
 * face whose stated rule is that nothing is boxed, and they sat directly under a heading that follows the
 * rule. `play` carries the accent because it is the one action here with a consequence.
 */
function Actions({
  container,
  zone,
  onPlay,
  onOpenRooms,
}: {
  container: ContentItem;
  zone: ApiZoneState | null;
  onPlay: (item: ContentItem) => void;
  onOpenRooms?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  const menu = useItemMenu();
  return (
    <div className="cx-browse-actions">
      <button type="button" className="cx-play-btn" aria-label={t('browse.play')} title={t('browse.play')} onClick={() => onPlay(container)}>
        <PlayGlyph size={16} />
      </button>
      {/* The other two are the bar's figures, bare and without words: quieter than the one that
          plays, with the name of what they do on the pointer. */}
      {zone && (
        <button
          type="button"
          className="cx-shuffle-btn"
          data-round
          aria-label={t('browse.shuffle')}
          title={t('browse.shuffle')}
          onClick={() => {
            // Shuffle-play is two calls, in this order: the mode has to be on *before* the queue is
            // built, or the first track is the first track.
            void api.setShuffle(zone.id, true).then(() => api.play(zone.id, container.id));
          }}
        >
          <ShuffleGlyph size={15} />
        </button>
      )}
      {/* The whole record: after what plays, at the end of the queue, or onto a list. */}
      {zone && menu && (
        <button
          type="button"
          className="cx-shuffle-btn"
          data-round
          aria-haspopup="menu"
          aria-label={t('browse.rowMenu')}
          data-on={menu.openFor === container.id || undefined}
          onClick={(event) => menu.open(container, event.currentTarget)}
          title={t('browse.rowMenu')}
        >
          <QueueGlyph size={16} />
        </button>
      )}
      {/* Where this will play, said out loud. A browser that does not name the room is a browser you
          press play in and then go looking for the music. */}
      {zone && onOpenRooms && (
        <span className="cx-browse-room mono">
          {t.rich('browse.playIn', {
            room: (
              <button type="button" className="cx-wire mono" data-rooms-door onClick={onOpenRooms}>
                {zone.name}
                <ForwardGlyph size={11} />
              </button>
            ),
          })}
        </span>
      )}
    </div>
  );
}

/**
 * What a search found, with where to go next beside it — or, with nothing to stand beside it, just
 * the shelves themselves, so a page that is not a search keeps the layout it has always had.
 */
function Results({ side, children }: { side: React.ReactNode; children: React.ReactNode }) {
  if (!side) {
    return <>{children}</>;
  }
  return (
    <div className="cx-results">
      <div className="cx-results-main">{children}</div>
      {side}
    </div>
  );
}

export function Browse({
  zone,
  zones,
  root,
  services = [],
  onExit,
  onOpenRooms,
  search,
}: {
  zone: ApiZoneState | null;
  /** Every room, for what is wired in: an input says which rooms it is already playing in. */
  zones: ApiZoneState[];
  /** What the server offers, for the notes a search leaves: which service did not answer, which cannot be asked. */
  services?: ContentService[];
  /** Where to start: a service root, or nothing for the catalogue's own root. */
  root: BrowseNode;
  /** Called when the back link is pressed at the top of the stack. */
  onExit: () => void;
  /** The way to the desk, from the head of a record: "play in · this room" is a door, not a label. */
  onOpenRooms?: (() => void) | undefined;
  /**
   * On a desk the question stands at the head of the page, in the title's place and the page's own
   * type, asked for by the top line's glass or `/` (`asked`). `onEnd` puts it away: back to where
   * it was asked, or, gone on into a record, staying there. Without it, as on a phone, the page has
   * its own field beside its title.
   */
  search?: { asked: boolean; onEnd: (back: boolean) => void } | undefined;
}) {
  const api = useApi();
  const t = useT();
  const { content } = useServer();
  /* The front of Music: the house's own collection. Held here, above the page that draws it, so
     it is still where it was left when a record opened from it is closed again. */
  const phone = !search;
  const cat = useCatalogue(root.tab, root.sort);
  /* An admin setting up the sources, in the catalogue's place; the head steps back meanwhile. */
  const session = useSession();
  const [configuring, setConfiguring] = useState(false);
  /* Where the front's sources stand, in its head: see `Catalogue`. */
  const [catSide, setCatSide] = useState<HTMLElement | null>(null);
  /* A source's panel opened from this page: a refusal's account, or a line-in to wire in. */
  const [door, setDoor] = useState<Source | 'linein' | null>(null);
  /* The record we are going back from lands on its tile — see `Tile`'s `anchor`. */
  const [returning, setReturning] = useState<string | null>(null);
  const detailLanding = useCoverAnchor();
  /* A person's name, pressed in the bill of names, lands on the title here (`nameMorph`). */
  const nameLanding = useCallback((element: HTMLElement | null) => {
    if (element) {
      holdForName(element);
      requestAnimationFrame(() => requestAnimationFrame(() => flyNameTo(element)));
    }
  }, []);
  /** The path, so back is a pop rather than a re-browse from the top. */
  const [stack, setStack] = useState<BrowseNode[]>([root]);
  const [listing, setListing] = useState<ContentListing | null>(null);
  /** What is behind each door, gathered before paint — see the browse effect. */
  const [peeks, setPeeks] = useState<Record<string, ContentItem[]>>({});
  const [loading, setLoading] = useState(true);
  /* What the page shows a search for, and what the field holds. Two, because the page follows the
     field in a movement of its own when a search starts or ends, and a field must never wait. */
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  const shown = useRef(query);
  shown.current = query;
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ContentSection[]>([]);
  /* The services that did not answer the last search, by id. Shown, because a result that is silently
     missing a service is a result that lies. */
  const [failed, setFailed] = useState<string[]>([]);
  /*
   * The service turned the listing away — a dead token, a rate limit. The server says so with a
   * 502 rather than an empty page, and so does this: "nothing here" over a library of four hundred
   * records is the one thing a shelf must never say.
   */
  const [refused, setRefused] = useState<Refusal | null>(null);
  /* Bumped by "try again": the listing effect runs on it. */
  const [attempt, setAttempt] = useState(0);
  /* The search's song buckets opened out past their first ten, by section id. */
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  /* A recording's other editions shown under it, by the lead row's id. */
  const [editions, setEditions] = useState<Set<string>>(() => new Set());
  const [about, setAbout] = useState<ContentAbout | null>(null);
  const field = useRef<HTMLInputElement>(null);
  /*
   * Paging state for the listing.
   *
   * One page of `PAGE` used to be the whole listing: a library of 362 artists stopped at the 120th
   * and there was nothing on the page to say the rest existed. `cursor` is how many rows the server
   * has handed over — the offset of the next page — counted from the responses rather than from what
   * is on screen, so a provider that repeats a row still advances instead of asking for the same page
   * forever. `done` is the other stop: `total` is allowed to be null, and a short page is the only
   * thing that reliably means "no more".
   */
  const cursor = useRef(0);
  const [done, setDone] = useState(false);
  const [paging, setPaging] = useState(false);
  const inFlight = useRef(false);
  /** The scroll container, as the observer's frame of reference — the page itself does not scroll. */
  const scroller = useRef<HTMLDivElement>(null);
  /** The mark at the end of the listing: when it comes into view, the next page is asked for. */
  const sentinel = useRef<HTMLDivElement>(null);

  const here = stack[stack.length - 1] ?? {};

  /*
   * The search key, from anywhere.
   *
   * The field stands at the head of the front, so being asked for it means going there first —
   * out of whatever record is open — and taking the focus once the field is on the page. It was
   * a `querySelector` one frame after the page was asked for, which is before a page that was
   * not open has a field at all: the key went to Music and left the cursor nowhere.
   */
  const finding = useRef(false);
  useEffect(() => {
    if (root.find === undefined) {
      return;
    }
    finding.current = true;
    setStack((prev) => (prev.length > 1 ? prev.slice(0, 1) : prev));
  }, [root.find]);
  useEffect(() => {
    if (finding.current && field.current) {
      finding.current = false;
      field.current.focus();
    }
  });
  /** The front of the catalogue: nothing to browse, the collection itself. */
  const atRoot = stack.length === 1 && !here.id;
  /* The radio and what is wired in are pages of their own, not kinds of music: each has its word in
     the top line, and on a phone its tab along the foot. */
  const own = atRoot && !query && (root.tab === 'radio' || root.tab === 'inputs') ? root.tab : null;

  // Re-browse whenever the top of the stack changes. A search takes over the pane without touching
  // the stack, so clearing the field returns you to exactly where you were browsing.
  useEffect(() => {
    if (atRoot) {
      // The front is the catalogue's, which keeps its own pages — see `useCatalogue`.
      setListing(null);
      setRefused(null);
      setPeeks({});
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    /*
     * Drop what was on screen before asking for the next thing.
     *
     * The title comes off the stack and updates on the click, while the items came off the last response
     * and did not — so for the three seconds a service takes to answer, the page showed one record's name
     * over another record's tracks. Clearing it means the heading and the body always agree, and the
     * ghosts below fill the gap.
     */
    setListing(null);
    setRefused(null);
    setPeeks({});
    cursor.current = 0;
    setDone(false);
    setPaging(false);
    inFlight.current = false;
    void content
      .browse(here.id, 0, PAGE)
      .then(async (next) => {
        /*
         * A doors page is composed *before* it paints.
         *
         * Which doors open out into shelves, and what the billboard can feature, both come from the
         * peeks — so the page waits for them (briefly; see `PEEK_WAIT_MS`) and then renders once,
         * whole. The alternative was doors morphing into shelves and a billboard dropping in above
         * them a beat after the page landed. Skipped when the server sent sections: that page is
         * already composed, and peeking every category of a cloud service is a fan of upstream
         * requests nobody asked for.
         */
        const found: Record<string, ContentItem[]> = {};
        const pool = next.items ?? [];
        if ((next.sections ?? []).length === 0 && doorlike(pool)) {
          await Promise.race([
            Promise.all(
              pool.map(async (door) => {
                const inside = await peek(content, door.id);
                found[door.id] = inside.items;
              }),
            ),
            new Promise((resolve) => setTimeout(resolve, PEEK_WAIT_MS)),
          ]);
        }
        if (!cancelled) {
          setListing(next);
          cursor.current = pool.length;
          // A first page shorter than asked for is the whole listing, whatever `total` claims.
          setDone(pool.length < PAGE);
          // Copied at the moment of the set: stragglers keep mutating `found` after the race and
          // must not reach under a page that has already decided its shape.
          setPeeks({ ...found });
          setLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setListing(null);
          setRefused(refusalOf(error));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [content, here.id, attempt, atRoot]);

  /*
   * The catalogue is left where it was.
   *
   * A record opened from the four-hundredth sleeve closes onto the four-hundredth sleeve. The
   * rows are still held (see `cat`), so all that has to be remembered is how far down the page
   * was — taken when a record is opened from the front, and put back before the front paints.
   */
  const frontScroll = useRef(0);
  useLayoutEffect(() => {
    if (atRoot && scroller.current) {
      scroller.current.scrollTop = frontScroll.current;
    }
  }, [atRoot]);

  /* Search, debounced. Two characters is the floor — a one-letter search asks every provider for
     everything and then throws it away. */
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setFailed([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      void content
        .search(trimmed, { limit: 24 })
        .then((found) => {
          /*
           * Kept in its buckets, as shelves.
           *
           * This used to flatten every kind into one grid on the argument that the art face does not
           * label a result by kind — which was true of the *row*, and stopped being true of the page
           * when browsing grew shelves. Eighty squares in one wall makes the album you were looking for
           * indistinguishable from the eleven tracks off it; four shelves called albums, songs, artists
           * and playlists is the same information sorted, in the presentation the rest of browsing
           * already uses. The bucket name is the section name, so nothing here has to know the kinds.
           */
          setResults(
            Object.entries(found.items)
              .map(([kind, items]) => ({
                id: kind,
                name: kind,
                items: (items ?? []).filter(Boolean),
              }))
              .filter((section) => section.items.length > 0),
          );
          setFailed(found.services.filter((entry) => entry.failed).map((entry) => entry.service));
          setSearching(false);
        })
        .catch(() => setSearching(false));
    }, 260);
    return () => clearTimeout(timer);
  }, [content, query]);

  /* Do the results come from more than one service? Only then does a sleeve need to say whose it is. */
  const mixed = useMemo(() => new Set(results.flatMap((section) => section.items.map((item) => item.service))).size > 1, [results]);
  const radio = services.find((service) => service.id === 'radio');
  /* The radio, when the server has one and it declares nothing searchable. */
  const radioService = useMemo(
    () => services.find((service) => service.id === 'radio' && service.searchableKinds.length === 0) ?? null,
    [services],
  );

  /* Going a page deeper or back is a change of page: the heading goes with what is under it. */
  /* The frame's search, as it is now, for the movements below that leave a search for a record. */
  const frame = useRef(search);
  frame.current = search;
  const open = useCallback((item: ContentItem) => {
    setTyped('');
    frame.current?.onEnd(false);
    swap(() => {
      setQuery('');
      setStack((prev) => {
        if (prev.length === 1 && !prev[0]?.id) {
          frontScroll.current = scroller.current?.scrollTop ?? 0;
        }
        return [...prev, { id: item.id, label: item.name, kind: item.kind, ...(item.coverUrl ? { seed: item } : {}) }];
      });
    });
  }, []);
  /* A door on the front: a service, a folder. */
  const enter = useCallback((node: BrowseNode) => {
    frontScroll.current = scroller.current?.scrollTop ?? 0;
    setTyped('');
    frame.current?.onEnd(false);
    swap(() => {
      setQuery('');
      setStack((prev) => [...prev, node]);
    });
  }, []);
  /* Searching keeps the page and its field; what is under them changes when a search starts or ends. */
  const ask = useCallback((next: string) => {
    setTyped(next);
    if (Boolean(next) === Boolean(shown.current)) {
      setQuery(next);
    } else {
      swap(() => setQuery(next), 'inner');
    }
  }, []);

  /* Its word pressed again while it is open: up to the front, out of whatever was opened from it. */
  const cameBy = useRef(root);
  useEffect(() => {
    const was = cameBy.current;
    cameBy.current = root;
    if (was === root || (root.find !== undefined && root.find !== was.find)) {
      return;
    }
    if (shown.current) {
      ask('');
    }
    swap(() => setStack((prev) => (prev.length > 1 ? prev.slice(0, 1) : prev)));
  }, [root, ask]);

  /* The question at the head of the page, on a desk: asked for, or with something typed in it. */
  const asking = search !== undefined && (search.asked || typed !== '');
  /* Put away: emptied, and back to where it was asked. */
  const leave = useCallback(() => {
    ask('');
    frame.current?.onEnd(true);
  }, [ask]);

  const back = useCallback(() => {
    if (query || frame.current?.asked) {
      leave();
      return;
    }
    if (stack.length > 1) {
      /* Going back from a record: its sleeve is measured here and lands on the tile it came from. */
      const sleeve = document.querySelector<HTMLElement>('.cx-detail-cover');
      const id = listing?.container?.id;
      const flies = Boolean(sleeve && id && captureCoverFrom(sleeve));
      swap(() => {
        if (flies && id) {
          setReturning(id);
        }
        setStack((prev) => prev.slice(0, -1));
      });
      return;
    }
    onExit();
  }, [query, stack.length, onExit, listing, leave]);

  const play = useCallback(
    (item: ContentItem) => {
      if (zone) {
        void api.play(zone.id, item.id);
      }
    },
    [api, zone],
  );

  const container = listing?.container ?? null;

  /*
   * A list of the house: its rows can be taken off it, and it can be renamed and thrown away, all
   * from the one menu (`ItemMenu`). The page reads the list again when the menu changed one, and
   * leaves when the list it shows is gone.
   */
  const menu = useItemMenu();
  const ownList = Boolean(menu?.isOwnList(container?.id));
  const revision = menu?.revision ?? 0;
  const seen = useRef(revision);
  const containerId = container?.id;
  const gone = menu?.deleted ?? null;
  useEffect(() => {
    if (revision === seen.current) {
      return;
    }
    seen.current = revision;
    if (gone && gone === containerId) {
      back();
      return;
    }
    if (ownList) {
      setAttempt((n) => n + 1);
    }
  }, [revision, gone, containerId, ownList, back]);

  /*
   * The order of a list of the house is set by carrying a row, as in the queue. A row is named by
   * where it stands, and it lands where the row it was let go over stood — which is what the
   * contract's `from` and `to` are. Nothing is moved here: the list is read again.
   */
  const carry = useRowDrag((id, target) => {
    if (!ownList || !containerId) {
      return;
    }
    void api.movePlaylistItem(containerId, Number(id), Number(target)).then(
      () => setAttempt((n) => n + 1),
      () => undefined,
    );
  });

  /*
   * The story around the container, when the server can tell one (`ContentAbout`). Fetched after
   * the listing rather than with it, so browsing never waits on prose — the page composes itself
   * and the biography joins it, or quietly never does.
   */
  const aboutId = container?.id ?? null;
  useEffect(() => {
    setAbout(null);
    if (!aboutId) {
      return undefined;
    }
    let cancelled = false;
    void aboutOf(content, aboutId).then((story) => {
      if (!cancelled) {
        setAbout(story);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [content, aboutId]);

  /*
   * Is there more of this listing than has arrived?
   *
   * Two stops, because the API documents two. `total` is the count when the provider can give one —
   * Apple Music says 362 artists — and `done` covers the case it cannot: `total` is explicitly
   * allowed to be null, and then a page shorter than the one asked for is the only honest signal.
   * Either stop alone leaves a library truncated or a scroll asking forever.
   */
  const more =
    !query &&
    !loading &&
    listing !== null &&
    !done &&
    (listing.total === null || listing.items.length < listing.total);

  /** The next page, appended. */
  const grow = useCallback(() => {
    if (inFlight.current) {
      return;
    }
    const at = cursor.current;
    const of = listing?.container?.id ?? null;
    inFlight.current = true;
    setPaging(true);
    void content
      .browse(here.id, at, PAGE)
      .then((next) => {
        const fresh = next.items ?? [];
        cursor.current = at + fresh.length;
        if (fresh.length < PAGE) {
          setDone(true);
        }
        setListing((cur) => {
          // A page that arrives after you have moved on belongs to the listing you left.
          if (!cur || (cur.container?.id ?? null) !== of) {
            return cur;
          }
          const held = new Set(cur.items.map((item) => item.id));
          return {
            ...cur,
            items: [...cur.items, ...fresh.filter((item) => !held.has(item.id))],
            total: next.total ?? cur.total,
          };
        });
      })
      .catch(() => {
        // A failed page is the end of the listing as far as this view is concerned: retrying on every
        // scroll event would hammer a provider that is already not answering.
        setDone(true);
      })
      .finally(() => {
        inFlight.current = false;
        setPaging(false);
      });
  }, [content, here.id, listing]);

  /*
   * Paging by looking, not by pressing.
   *
   * The mark sits under the last row and the next page is fetched while it is still 800px away, so
   * the grid grows before the bottom of it is ever reached — no button, no spinner in the common
   * case, which is the only version of this that suits a face with no motion in it.
   */
  useEffect(() => {
    const mark = sentinel.current;
    if (!mark || !more) {
      return undefined;
    }
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          grow();
        }
      },
      { root: scroller.current, rootMargin: '800px 0px' },
    );
    watch.observe(mark);
    return () => watch.disconnect();
  }, [more, grow]);

  // Search comes back in buckets and is rendered as shelves, so it takes the sections slot and leaves
  // the flat one empty — the two are never both populated.
  const items = query ? [] : (listing?.items ?? []);
  /* A search's buckets are named by their kind, in the reader's words, as they are drawn. */
  const sections = query ? results.map((section) => ({ ...section, name: pluralOf(section.id) })) : (listing?.sections ?? []);

  /*
   * A table of contents, not a wall of empty squares.
   *
   * Nothing here has a picture and everything opens: that is a service root, a share, a folder of
   * folders. No longer conditional on the absence of sections — a home that sends shelves *and*
   * categories (Apple Music's does) used to draw the categories as a grid of empty grey tiles under
   * its shelves; as doors they are the same table of contents they are everywhere else.
   */
  const doors = !query && doorlike(items);

  /**
   * The recording this room is playing, if it is in this listing.
   *
   * Matched on the title, lower-cased. The catalogue's id for a track and the queue's id for the same
   * track are different strings — the queue entry is a position in a room's playback, the catalogue item
   * is a thing in a provider — so there is no id to compare. A title match across one album's worth of
   * rows is right in every case that matters and costs nothing when it is wrong: a row is lit that would
   * otherwise not have been.
   */
  const nowPlaying = zone?.track?.title?.trim().toLowerCase() ?? '';
  /*
   * Is this a record or a shelf?
   *
   * Playable-but-not-browsable is what a track is, and a listing that is mostly those is an album,
   * a playlist or a station list — which wants rows. Anything else wants covers. Judged from the
   * items rather than from `container.kind`, because `kind` is an open set and providers disagree
   * about what to call a playlist.
   */
  const trackish = items.length > 0 && items.filter((item) => item.playable && !item.browsable).length / items.length > 0.6;
  /*
   * The name you pressed wins over the name the server holds.
   *
   * They are almost always the same word — a row's `name` becomes the stack label becomes the next
   * page's `container.name`. The one place they differ is a service's own root: the nav says
   * `Library` and the provider names its root category after itself (`Local Media`), which put a
   * heading on the page that repeated the first row under it and matched nothing anyone pressed.
   * The container's name stays the answer where no label exists — a deep link, a search result.
   */
  /* In a search, the sections that are all people or all lists stand beside the answer. */
  const listed = (section: { items: ContentItem[] }): boolean =>
    section.items.length > 0 && section.items.every((item) => item.kind === 'artist' || item.kind === 'playlist');
  const beside = query ? sections.filter(listed) : [];
  const primary = query ? sections.filter((section) => !listed(section)) : sections;

  const title = query ? t('browse.results') : (here.label ?? container?.name ?? t('browse.music'));

  /*
   * An object, as opposed to a shelf.
   *
   * A container with its own picture is a *thing* — an album, a playlist, an artist — and a thing
   * gets the hero: its picture large, its name on it, the two things you can do to it. A category
   * or a service root keeps the plain heading; a shelf is not an object and giving it a hero would
   * be inventing one. `detail` narrows the heroes to the track-listed kind (an album, a running
   * order), which is what decides the run line and the numbered rows below.
   */
  /* The record itself, or — while it loads — what the tile that opened it already knew. */
  const hero = !query ? (container?.coverUrl ? container : (here.seed ?? null)) : null;
  /* A record's own page names its artist, and that name is a door to everything by them — the same
     move the stage makes with the record it is playing. See `useOrigin`. */
  const heroArtist = useResolved('artist', hero?.artist, hero?.service);
  /* What was pressed, for the shape the page waits in; a page opened from elsewhere says it by its seed. */
  const opening = here.kind ?? here.seed?.kind;
  /* A record is one before its tracks are in: the page that waits is laid out as the page that comes. */
  const awaited = loading && items.length === 0 && (opening === 'album' || opening === 'playlist');
  const detail = hero && (trackish || awaited) ? hero : null;
  /*
   * A list somebody put together, as opposed to a record somebody made.
   *
   * A record's rows are its own tracks: they share its sleeve and mostly its artist, so a row is
   * a number and a title. A playlist's rows each come off a record of their own, and what tells
   * them apart at a glance is that record — so each row wears its sleeve where the number was,
   * and says who it is by.
   */
  const gathered = detail?.kind === 'playlist';

  /*
   * The record in the window — see `Billboard`.
   *
   * Only a home-like page dresses one: a page with its own hero is about that hero, a track list is
   * a record's own inside, and a search is a question. The pool is everything with a sleeve that the
   * page already knows about — the sections it was sent, or the peeks it composed — walked by the
   * day so the window changes tomorrow and holds still today. Sections win over peeks because they
   * are the service's own idea of "put this forward", which is closer to an editor than a folder is.
   */
  const spotlight = ((): { item: ContentItem; from: string } | null => {
    if (query || hero || trackish || loading || atRoot) {
      return null;
    }
    const fromSections = sections.flatMap((section) =>
      section.items.filter((entry) => entry.coverUrl).map((entry) => ({ item: entry, from: section.name })),
    );
    const fromPeeks = items.flatMap((door) =>
      (peeks[door.id] ?? []).filter((entry) => entry.coverUrl).map((entry) => ({ item: entry, from: door.name })),
    );
    const pool = fromSections.length > 0 ? fromSections : fromPeeks;
    return pool[DAY % pool.length] ?? null;
  })();

  /*
   * Round for a person, square for a record — the one presentation decision `kind` makes here.
   * Presentation only, with a safe fallback: an unknown kind simply stays square, which is never
   * wrong, so the open set stays open.
   */
  const portrait = hero?.kind === 'artist';

  /*
   * Whose face this is.
   *
   * A person's container can come back describing one of their records: Apple Music answers the
   * browse of an artist with the first album's name and its sleeve, which is how the Parachutes
   * cover ended up standing in for the band. The tile that opened the page knew who this was — it
   * came from a search, which does describe the artist — so for a person its picture wins.
   *
   * It is also the only picture on this page that may be cropped. A photograph of a person can be
   * composed to a page; a sleeve cannot, and without a photograph the page keeps the circle rather
   * than take a knife to a record cover.
   */
  /*
   * A listing long enough to need finding rather than reading, and already in the order an index
   * would read it in.
   *
   * Twelve is about where a grid stops being a page you take in at a glance and starts being a rack
   * — under that, a letter over five names is a divider card in a box of six records. One kind at a
   * time, because a letter over a mixture of albums and folders is filing two things under one rule.
   * And never a menu: a service's own categories are a way in, not a collection, and six of them do
   * not need an alphabet. The rest is up to the listing itself — see `alphabetical`.
   */
  const indexed = useMemo(() => {
    if (query || items.length < 12) {
      return false;
    }
    const kind = items[0]?.kind;
    if (!kind || kind === 'category' || kind === 'folder' || !items.every((item) => item.kind === kind)) {
      return false;
    }
    return alphabetical(items);
  }, [query, items]);

  const face = portrait ? here.seed?.coverUrl : undefined;
  const heroArt = face ?? hero?.coverUrl;

  /* What this person made. Not in the listing — browsing an artist answers with their top songs —
     so it is one search under the strict rule. See `Artist`. */
  const records = useArtistRecords(portrait ? title : undefined, hero?.service, items);

  /**
   * `album · Spotify · 24 tracks · 1 hr 32 min` — what the object is, where it is kept, and the
   * two numbers anyone wants of it. The kind is said only where it is one of the two words a
   * listener uses; a folder of files is not helped by being called a folder.
   */
  /*
   * A record's name, without what the store files onto it. `Shadows on Vinyl - EP` is called
   * Shadows on Vinyl and is an EP; `(Deluxe Edition)` is which of it this is. Both go to the line
   * above the name, where what kind of record it is is said already.
   */
  const shape = detail?.kind === 'album' ? title.match(/\s+[-–]\s+(single|ep)$/i)?.[1] : undefined;
  const named = detail?.kind === 'album' ? splitTitle(shape ? title.replace(/\s+[-–]\s+(single|ep)$/i, '') : title) : null;
  const recordTitle = named?.main ?? title;

  const runLine = ((): string => {
    /* A person has no running time. Theirs is how much there is of them — and how much there is
       is what the provider says, not how many rows have been fetched so far. */
    if (portrait) {
      return artistLine(records.length, listing?.total ?? items.length);
    }
    if (!detail) {
      return '';
    }
    const seconds = items.reduce((total, item) => total + (item.duration ?? 0), 0);
    const kept = detail.service;
    const parts = [
      ...(shape ? [shape.toLowerCase() === 'ep' ? t('browse.run.ep') : t('browse.run.single')] : detail.kind === 'album' ? [t('browse.run.album')] : detail.kind === 'playlist' ? [t('browse.run.playlist')] : []),
      ...(named?.tags ?? []),
      ...(kept ? [services.find((service) => service.id === kept || kept.startsWith(`${service.id}@`))?.name ?? kept] : []),
      /* While it waits it says what it is and where it is kept; the count comes with the tracks. */
      ...(items.length > 0 ? [t('browse.run.tracks', { count: items.length })] : []),
    ];
    if (seconds > 0) {
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.round((seconds % 3600) / 60);
      parts.push(hours > 0 ? t('browse.run.hoursMinutes', { hours, minutes }) : t('browse.run.minutes', { minutes }));
    }
    return parts.join(' · ');
  })();

  return (
    <div className="cx-browse" ref={scroller} data-front={(atRoot && !query && !asking) || undefined}>
      {/* The container's own artwork, washed out behind its title — the one flourish in this view,
          and only when there is a picture to wash. */}
      {hero && (
        <>
          <span className="cx-browse-bg" style={{ backgroundImage: itemCoverCss(heroArt) }} />
          <span className="cx-browse-fade" />
        </>
      )}

      <div
        className="cx-browse-inner"
        data-detail={hero ? '' : undefined}
        data-search={query || asking ? '' : undefined}
        data-asking={(asking && !query) || undefined}
        data-root={(atRoot && !query && !asking) || undefined}
        data-spotlight={(spotlight && !query) || undefined}
        data-depth={stack.length}
      >
        {asking ? (
          <span className="mono cx-browse-back" data-what>
            {t('browse.searchEverything')}
          </span>
        ) : (
          <button type="button" className="mono cx-browse-back" onClick={back}>
            <BackGlyph size={13} />
            {t('browse.back')}
          </button>
        )}

        {asking ? (
          /*
           * The question, where the page's title stands and in its type, at the size of a page's
           * greeting: what is typed is what the page is about. Escape empties it, and empty, puts
           * it away.
           */
          <div className="cx-browse-head cx-ask">
            <input
              ref={field}
              className="disp cx-ask-input"
              type="search"
              value={typed}
              placeholder={t('browse.askPlaceholder')}
              aria-label={t('browse.searchLabel')}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => ask(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                if (typed) ask('');
                else leave();
              }}
            />
          </div>
        ) : hero ? (
          /*
           * The thing itself, as the left half of the page.
           *
           * Sleeve or portrait, what it is, what it is called, who by, and the two things you can do
           * to it — the same furniture the stage gives a playing track, because a record you are
           * looking at and a record that is playing are the same kind of object. Sticky, so the
           * picture stays with you down a hundred-track playlist: the list is the thing that
           * scrolls, not the thing it belongs to.
           */
          <header
            className="cx-detail"
            data-portrait={portrait || undefined}
            data-photo={face ? '' : undefined}
            data-listed={detail ? '' : undefined}
          >
            <span className="cx-detail-art">
              <span className="cx-detail-bloom" style={{ backgroundImage: itemCoverCss(heroArt) }} />
              <span
                className="cx-detail-cover"
                style={{ backgroundImage: itemCoverCss(heroArt) }}
                {...detailLanding}
              >
                <Motion src={hero.animatedCoverUrl} />
              </span>
            </span>

            {runLine && <span className="mono cx-detail-kind">{runLine}</span>}
            <h1 className="disp cx-detail-title" data-len={titleStep(recordTitle)} ref={portrait ? nameLanding : undefined}>
              {recordTitle}
            </h1>
            {/* An artist's page is named after them; saying it twice is not two facts. */}
            {hero.artist && hero.artist.trim().toLowerCase() !== recordTitle.trim().toLowerCase() && (
              <Origin
                className="cx-detail-sub"
                text={hero.artist}
                item={heroArtist}
                onOpen={open}
                title={t('browse.everythingBy', { artist: hero.artist })}
              />
            )}

            {hero.playable && <Actions container={hero} zone={zone} onPlay={play} onOpenRooms={onOpenRooms} />}
          </header>
        ) : configuring && atRoot && !query ? null /* The sources' setup has a head of its own: see `Catalogue`. */ : (
          <div className="cx-browse-head">
            <div className="cx-browse-title-row">
              {/* The front is headed by what it is showing — the albums, the artists — and that
                  heading is also how you change it. See `CatalogueKinds`. */}
              {own ? (
                <>
                  <h1 className="disp cx-browse-title">{t(own === 'radio' ? 'catalogue.radio' : 'catalogue.tabs.inputs')}</h1>
                  {own === 'radio' && radio && <Dials root={radio.rootId} onOpen={open} />}
                </>
              ) : atRoot && !query ? (
                <>
                  <CatalogueKinds cat={cat} />
                  <div className="cx-cat-side" ref={setCatSide} />
                </>
              ) : <h1 className="disp cx-browse-title">{title}</h1>}
              {/* How much of it there is. Only for a listing of things — the count of a page of
                  categories is a fact about the menu, not about the music. */}
              {!query && !doors && listing?.total ? (
                <span className="mono cx-browse-count">{listing.total}</span>
              ) : null}

              {phone && !own && (
                <div className="cx-search">
                  <SearchGlyph size={15} />
                  <input
                    ref={field}
                    type="search"
                    value={typed}
                    placeholder={t('browse.searchPlaceholder')}
                    onChange={(event) => ask(event.target.value)}
                    // The key the field itself names. Most engines clear a search field on it by
                    // themselves and one does not, and the word beside the field is a promise.
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && typed) {
                        event.preventDefault();
                        ask('');
                      }
                    }}
                  />
                  {/* The key that gets you here, and the one that gets you out — where there are keys. */}
                  {HAS_KEYS && <kbd className="cx-search-key mono">{typed ? 'esc' : '/'}</kbd>}
                </div>
              )}
            </div>

            {/* A shelf's own controls, when the shelf is itself playable. A category is not. */}
            {/* Only for a thing that is itself a record — an album, a playlist. "Play New Releases" is a
                button on a category, and a category is a place, not a thing you press play on. */}
            {!query && container?.playable && container.coverUrl && (
              <Actions container={container} zone={zone} onPlay={play} onOpenRooms={onOpenRooms} />
            )}
          </div>
        )}

        {/*
          One wrapper for everything the header introduces, so the desktop's two-column detail
          layout has exactly three children to place — back, the hero, and this — instead of five
          auto-flowing blocks landing wherever the grid's cursor happens to be.
        */}
        <div className="cx-browse-body" data-toc={(doors && !atRoot) || undefined}>
          {/*
           * Inside a service, the categories are a table of contents in the margin.
           *
           * They were rows between the shelves — Albums opened out into a shelf, Songs a line of type,
           * Artists a shelf again — which made the page's rhythm depend on which categories happened to
           * have pictures. As a column beside the shelves they are what they are: the way the service
           * is organised, read top to bottom, while the shelves show what is in it. A magazine's
           * contents page and its spreads, not a list with pictures in some of the rows.
           */}
          {doors && !atRoot && (
            <nav className="cx-toc" aria-label={t('browse.contentsLabel')}>
              <span className="cx-toc-lbl mono">{t('browse.contents')}</span>
              {items.map((item) => {
                const inside = peeks[item.id] ?? [];
                return (
                  <button type="button" className="cx-toc-item" key={item.id} onClick={() => open(item)}>
                    <span className="cx-toc-name disp">{item.name}</span>
                    {inside.length > 0 && (
                      <span className="cx-toc-sub">
                        {inside
                          .map((entry) => entry.name)
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(' · ')}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* The window dressing, above everything the page lists — see `Billboard`. */}
          {spotlight && !atRoot && (
            <Billboard
              item={spotlight.item}
              from={spotlight.from}
              onOpen={() => open(spotlight.item)}
              onPlay={() => play(spotlight.item)}
            />
          )}

          {/* Who this is, when the server can say — see `About`. Keyed so a new container starts
              folded rather than inheriting the last one's `more`. */}
          {!query && about && <About about={about} key={aboutId ?? 'none'} />}

          {/* Ghosts only when there is nothing else to look at: a re-search should not blank the results
              it is about to replace. */}
          {((loading && !query) || searching) &&
            items.length === 0 &&
            sections.length === 0 &&
            (awaited && !query ? (
              <WaitingRows sleeves={opening === 'playlist'} />
            ) : (
              <Waiting />
            ))}

          {!loading && !searching && items.length === 0 && sections.length === 0 && (!atRoot || query) && (
            <Empty
              query={query}
              name={here.label ?? container?.name ?? null}
              refused={refused}
              serviceName={(id) => services.find((service) => service.id === id || id.startsWith(`${service.id}@`))?.name ?? id}
              onRetry={() => setAttempt((n) => n + 1)}
              onMend={session?.admin && refused && sourceOf(refused.service) ? () => setDoor(sourceOf(refused.service)) : undefined}
            />
          )}
          <SourceDoor source={door} onClose={() => setDoor(null)} />

          {/*
           * What was found. Songs and records are the answer and take the page; people and lists are
           * where you go next, so in a search they stand in a column of their own beside it.
           */}
          <Results
            side={
              beside.length > 0 ? (
    <aside className="cx-results-side">
                  {beside.map((section) => (
                    <section className="cx-listsec" key={section.id}>
                      <span className="cx-sec-lbl mono">{section.name}</span>
                      <div className="cx-lrows">
                        {section.items.slice(0, 6).map((item) => (
                          <button type="button" className="cx-lrow" key={item.id} onClick={() => open(item)}>
                            <span
                              className="cx-lrow-art"
                              data-person={item.kind === 'artist' || undefined}
                              style={{ backgroundImage: itemCoverCss(item.coverUrl) }}
                            />
                            <span className="cx-lrow-name">{item.name}</span>
                            <ForwardGlyph size={11} />
                          </button>
                        ))}
                      </div>
                    </section>
                  ))}
                </aside>
              ) : null
            }
          >
          {primary.map((section) => (
            <section
              className="cx-shelf"
              key={section.id}
              data-mixed={mixed || undefined}
              data-lead={(!query && section.items.length >= 3 && !section.items.every((item) => item.kind === 'track')) || undefined}
            >
              <div className="cx-sec-head">
                <span className="cx-sec-lbl mono">{section.name}</span>
                <span className="cx-sec-rule" />
                {sections.length > 1 && section.items.every((item) => item.kind === 'track') && foldEditions(section.items).length > SONGS_FIRST && (
                  /* Twenty songs in two columns filled the window and put the albums and the artists
                     under the fold, where nobody found them. Ten, and the rest when they are wanted —
                     the artist page's "all 60" is the same figure. */
                  <button
                    type="button"
                    className="cx-sec-more mono"
                    onClick={() =>
                      setOpened((prev) => {
                        const next = new Set(prev);
                        if (next.has(section.id)) next.delete(section.id);
                        else next.add(section.id);
                        return next;
                      })
                    }
                  >
                    {opened.has(section.id) ? t('browse.fewer') : t('browse.all', { count: foldEditions(section.items).length })}
                    <ForwardGlyph size={12} />
                  </button>
                )}
              </div>
              {section.items.length > 0 && section.items.every((item) => item.kind === 'track') ? (
                /* Songs are rows. A song as a 160px tile is a sleeve with the wrong name under it —
                   the album's picture, the track's title — and eight of them in a row say nothing a
                   list does not say better, with the artist and the length beside each. */
                <div className="cx-trows" data-cols>
                  {(() => {
                    /* One row per recording. A catalogue knows four editions of the same song — the
                       album, the single, the compilation, the remaster — and listed them as four rows
                       that said the same thing; the person wanted the song. The first stands for them,
                       with the count, and the others open under it. */
                    const folded = foldEditions(section.items);
                    const shown = sections.length > 1 && !opened.has(section.id) ? folded.slice(0, SONGS_FIRST) : folded;
                    return shown.map((group, index) => (
                      <Fragment key={group.lead.id}>
                        <TrackRow
                          item={group.lead}
                          index={index}
                          thumb
                          badge={mixed ? group.lead.service : undefined}
                          note={group.others.length > 0 ? (phone ? `×${group.others.length + 1}` : t('browse.versions', { count: group.others.length + 1 })) : undefined}
                          noteName={phone && group.others.length > 0 ? t('browse.versions', { count: group.others.length + 1 }) : undefined}
                          noteOpen={editions.has(group.lead.id)}
                          onNote={() =>
                            setEditions((prev) => {
                              const next = new Set(prev);
                              if (next.has(group.lead.id)) next.delete(group.lead.id);
                              else next.add(group.lead.id);
                              return next;
                            })
                          }
                          playing={nowPlaying !== '' && group.lead.name.trim().toLowerCase() === nowPlaying}
                          paused={zone?.state !== 'playing'}
                          onPlay={() => play(group.lead)}
                        />
                        {editions.has(group.lead.id) &&
                          group.others.map((other) => (
                            <TrackRow
                              key={other.id}
                              item={other}
                              index={index}
                              thumb
                              edition
                              sub={other.album || other.artist}
                              badge={mixed ? other.service : undefined}
                              playing={false}
                              paused={zone?.state !== 'playing'}
                              onPlay={() => play(other)}
                            />
                          ))}
                      </Fragment>
                    ));
                  })()}
                </div>
              ) : (
                /* The mask on the right edge is what says "this row continues" without a scrollbar. */
                <div className="cx-shelf-row">
                  {section.items.map((item, index) => (
                    <Tile
                      key={item.id}
                      item={item}
                      index={index}
                      anchor={item.id === returning}
                      badge={mixed ? item.service : undefined}
                      onOpen={() => open(item)}
                      onPlay={() => play(item)}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
          </Results>

          {/*
           * What a search cannot say for itself.
           *
           * A service that did not answer leaves a hole shaped exactly like a result that does not exist,
           * so it is named. And the radio has no search of its own — its stations are dials to turn, not
           * names to type — which is worth one line and a door rather than a shelf that never fills.
           */}
          {query && !searching && (failed.length > 0 || radioService) && (
            <div className="cx-search-notes">
              {failed.length > 0 && (
                <p className="cx-search-note mono">
                  {t('browse.notAnswered', {
                    services: failed.map((id) => services.find((service) => service.id === id)?.name ?? id).join(', '),
                  })}
                </p>
              )}
              {radioService && (
                <p className="cx-search-note mono">
                  {t.rich('browse.radioNoSearch', {
                    open: (
                      <button
                        type="button"
                        className="cx-search-note-go mono"
                        onClick={() => enter({ id: radioService.rootId, label: radioService.name })}
                      >
                        {t('browse.openRadio')}
                      </button>
                    ),
                  })}
                </p>
              )}
            </div>
          )}

          {/* The front of Music: what the house has, as one collection — see `Catalogue`. */}
          {atRoot && !query && (
            <Catalogue
              cat={cat}
              side={catSide}
              services={services}
              scroller={scroller}
              returning={returning}
              nowPlaying={nowPlaying}
              paused={zone?.state !== 'playing'}
              inputs={<Sources zone={zone} zones={zones} inputs={cat.inputs} onDone={onExit} onSetUp={session?.admin ? () => setDoor('linein') : undefined} />}
              onOpen={open}
              onPlay={play}
              onOpenService={(service) => enter({ id: service.rootId, label: service.name })}
              onOpenFolder={(id, label) => enter({ id, label })}
              configuring={configuring}
              phone={phone}
              onConfigure={session?.admin ? setConfiguring : undefined}
            />
          )}

          {doors ? (
            /*
             * The table of contents, opened out where it can be.
             *
             * A door whose children carry artwork stops describing the shelf and becomes it: the
             * name turns into a shelf heading (still the way in to the whole folder) and the first
             * dozen sleeves stand under it, each openable and playable in place. A door with
             * nothing to show stays a door. The mix is the page's rhythm — Albums and Artists as
             * shelves, Folders as a line of type — and it was decided before paint (see the browse
             * effect), so nothing here morphs.
             */
            <div className="cx-doors">
              {items.map((item, index) => {
                const inside = peeks[item.id] ?? [];
                const artful = inside.filter((entry) => entry.coverUrl);
                return artful.length >= SHELF_MIN_ART ? (
                  <section className="cx-shelf cx-doorshelf" key={item.id} data-lead style={{ '--i': index } as React.CSSProperties}>
                    <button type="button" className="cx-doorshelf-head" onClick={() => open(item)}>
                      <span className="cx-doorshelf-name disp">{item.name}</span>
                      <span className="cx-doorshelf-go mono">
                        {t('browse.allShelf')} <ForwardGlyph size={13} />
                      </span>
                    </button>
                    <div className="cx-shelf-row">
                      {artful.map((entry, at) => (
                        <Tile
                          key={entry.id}
                          item={entry}
                          index={at}
                          under={item.name}
                          anchor={entry.id === returning}
                          onOpen={() => open(entry)}
                          onPlay={() => play(entry)}
                        />
                      ))}
                    </div>
                  </section>
                ) : null;
              })}
            </div>
          ) : portrait ? (
            <ArtistWork
              name={title}
              records={records}
              songs={items}
              nowPlaying={nowPlaying}
              paused={zone?.state !== 'playing'}
              returning={returning}
              onOpen={open}
              onPlay={play}
            />
          ) : trackish ? (
            <div className="cx-trows" data-record={detail ? '' : undefined}>
              {items.map((item, index) => (
                <TrackRow
                  key={item.id}
                  item={item}
                  index={index}
                  playing={nowPlaying !== '' && item.name.trim().toLowerCase() === nowPlaying}
                  paused={zone?.state !== 'playing'}
                  albumArtist={gathered ? undefined : detail?.artist}
                  thumb={gathered}
                  place={ownList && container ? { listId: container.id, position: index } : undefined}
                  onGrip={ownList && items.length > 1 ? carry.grip(String(index)) : undefined}
                  dragging={carry.dragId === String(index)}
                  over={carry.landing(String(index))}
                  onPlay={() => play(item)}
                />
              ))}
            </div>
          ) : (
            items.length > 0 &&
            (indexed ? (
              <LetterIndex items={items} returning={returning} onOpen={open} onPlay={play} />
            ) : (
              <div className="cx-grid">
                {items.map((item, index) => (
                  <Tile
                    key={item.id}
                    item={item}
                    index={index}
                    anchor={item.id === returning}
                    onOpen={() => open(item)}
                    onPlay={() => play(item)}
                  />
                ))}
              </div>
            ))
          )}

          {/*
            The end of what has arrived. Invisible while there is more coming (the grid simply grows),
            and a line of type only once a page is actually being waited on.
          */}
          {more && (
            <div className="cx-browse-more" ref={sentinel}>
              {paging && <span className="mono">{t('browse.more')}</span>}
            </div>
          )}

          {/*
            The names beside this one, as a shelf at the end of the page — where a person who has
            read the records above goes next. The same `Tile` as everywhere: a similar item is a
            full item, openable and playable, not a caption.
          */}
          {!query && about && about.similar.length > 0 && (
            <section className="cx-shelf cx-similar">
              <div className="cx-sec-head">
                <span className="cx-sec-lbl mono">{t('browse.besideThis')}</span>
                <span className="cx-sec-rule" />
              </div>
              <div className="cx-shelf-row">
                {about.similar.map((item, index) => (
                  <Tile
                    key={item.id}
                    item={item}
                    index={index}
                    onOpen={() => open(item)}
                    onPlay={() => play(item)}
                  />
                ))}
              </div>
            </section>
          )}

        </div>
      </div>
    </div>
  );
}

/**
 * The physical inputs, as a list.
 *
 * `GET /inputs` is server-level, not per zone — an input is selectable from anywhere — so this is a
 * list of the house's sockets and pressing one points the current room at it. `controllable: false`
 * (a turntable, a bare jack) means selecting it *is* the whole interaction, and saying so is more
 * use than offering transport buttons that will do nothing.
 */
/** The kinds of source that arrive on a room by themselves — a receiver someone cast to, not a thing picked here. */
const RECEIVER_KINDS = new Set(['airplay', 'spotify', 'bluetooth', 'linein']);

/**
 * An input's icon, from the server's hint.
 *
 * The hint is an open set, so the switch has a default rather than an exhaustive list; a value this build
 * has never seen gets the plain jack. Drawn inline like every glyph in this face, so they take the ink
 * around them.
 */
function InputGlyph({ icon }: { icon: string }) {
  const common = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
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

/** Where more stations are, over the ones the house keeps: the radio's own shelves, in the line and the
    type the sources have over the music. The line is there before its words, or the page would move. */
function Dials({ root, onOpen }: { root: string; onOpen: (item: ContentItem) => void }) {
  const { content } = useServer();
  const [doors, setDoors] = useState<ContentItem[]>([]);
  useEffect(() => {
    let current = true;
    void content
      .browse(root)
      .then((listing) => current && setDoors(listing.items.filter((item) => item.browsable)))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [content, root]);
  return (
    <div className="cx-narrow mono">
      <div className="cx-narrow-sources cx-dials">
        {doors.map((door) => (
          <button type="button" key={door.id} onClick={() => onOpen(door)}>
            {door.name}
            <ForwardGlyph size={9} />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The inputs page: what is wired into the server, playable from any room — and, under it, what is
 * arriving on rooms by itself.
 *
 * Two different things, kept apart on purpose. An input (`GET /inputs`) is a server-wide jack you *pick*
 * for a room; a receiver — AirPlay, Spotify Connect, Bluetooth — is set up per room in admin and shows
 * up only as that room's `source` once something is cast to it. The contract has no list of receivers,
 * so the second section is read off the zones: it says what the house is receiving right now, and
 * nothing about what it could.
 */
export function Sources({
  zone,
  zones,
  inputs,
  onDone,
  onSetUp,
}: {
  zone: ApiZoneState | null;
  zones: ApiZoneState[];
  inputs: ApiInput[];
  onDone: () => void;
  /** An admin's way to wire one in, the line-in panel; none for anyone else. */
  onSetUp?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();

  /* Which rooms are on which input, so a jack that is already playing somewhere says so. */
  const onInput = new Map<string, string[]>();
  for (const candidate of zones) {
    const id = candidate.source?.id;
    if (candidate.source?.kind === 'linein' && id) {
      onInput.set(id, [...(onInput.get(id) ?? []), candidate.name]);
    }
  }
  const receiving = zones.filter(
    (candidate) => candidate.source && RECEIVER_KINDS.has(candidate.source.kind) && !(candidate.source.id && onInput.has(candidate.source.id)),
  );

  return (
    <>
        {inputs.length === 0 ? (
          /* An empty room, not an empty page: say what would appear here and where it is set up. */
          <div className="cx-inputs-empty">
            <p className="cx-browse-empty mono">{t('browse.sources.nothingWired')}</p>
            <p className="cx-inputs-empty-txt">{t('browse.sources.wireSomething')}</p>
            {onSetUp && (
              <button type="button" className="cx-inputs-empty-go mono" onClick={onSetUp}>
                {t('browse.sources.setOneUp')}
              </button>
            )}
          </div>
        ) : (
          <div className="cx-inputs">
            {inputs.map((input) => {
              const rooms = onInput.get(input.id) ?? [];
              return (
                <button
                  type="button"
                  className="cx-input"
                  key={input.id}
                  data-on={rooms.length > 0 || undefined}
                  onClick={() => {
                    if (zone) {
                      void api.selectInput(zone.id, input.id);
                      onDone();
                    }
                  }}
                >
                  <span className="cx-input-ic">
                    <InputGlyph icon={input.icon} />
                  </span>
                  <span className="cx-input-meta">
                    <span className="cx-input-name">{input.name}</span>
                    {/* In the words of the person standing next to the turntable, not the person who
                        wrote the driver: `transport works` names a category of API call. */}
                    <span className="cx-input-sub mono">
                      {rooms.length > 0
                        ? t(input.controllable ? 'browse.sources.controllableNowIn' : 'browse.sources.uncontrollableNowIn', { rooms: rooms.join(', ') })
                        : t(input.controllable ? 'browse.sources.controllable' : 'browse.sources.uncontrollable')}
                    </span>
                  </span>
                  {zone && (
                    <span className="cx-input-go mono">
                      {t('browse.sources.playIn', { room: zone.name })}
                      <ForwardGlyph size={12} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {receiving.length > 0 && (
          <section className="cx-receivers">
            <div className="cx-hsec-head">
              <span className="cx-hsec-lbl mono">{t('browse.sources.arriving')}</span>
              <span className="cx-hsec-rule" aria-hidden="true" />
            </div>
            <div className="cx-inputs">
              {receiving.map((candidate) => (
                <div className="cx-input" key={candidate.id} data-receiver>
                  <span className="cx-input-ic">
                    <SpeakerGlyph size={18} waves={candidate.state === 'playing'} />
                  </span>
                  <span className="cx-input-meta">
                    <span className="cx-input-name">
                      {candidate.name}
                      <i className="cx-input-via"> · {candidate.source?.name || candidate.source?.kind}</i>
                    </span>
                    <span className="cx-input-sub mono">
                      {candidate.track?.title ? `${candidate.track.title}${candidate.track.artist ? ` — ${candidate.track.artist}` : ''}` : t(`browse.sources.state.${candidate.state}`)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
            <p className="cx-inputs-note">{t('browse.sources.receiversNote')}</p>
          </section>
        )}
    </>
  );
}

/**
 * The mini bar: what is playing, while you are looking at something else.
 *
 * The phone's, above its tabs; the desk has the strip along the foot of the frame. A hairline that is
 * the track's position, the sleeve, the name and the room, and a ring to stop it. Pressing anywhere
 * but the ring opens the player.
 */
export function MiniBar({ cur, onOpen }: { cur: Cur; onOpen: () => void }) {
  const api = useApi();
  const t = useT();
  const music = cur.music;
  /* The bar is on screen through every track change while you are reading the catalogue, so it
     dissolves like everything else that carries a record. */
  const artKey = artKeyOf(music?.track);
  const title = mainTitle(cur.title);
  const gone = useLeaving(title, title);

  if (!music) {
    return null;
  }

  return (
    <div className="cx-mini">
      <span className="cx-mini-prog">
        <i style={{ width: cur.pct }} key={`${cur.title}|${cur.durationSec}`} />
      </span>

      <button type="button" className="cx-mini-track" onClick={onOpen}>
        <span className="cx-mini-cov">
          <Crossfade
            artKey={artKey}
            cover={itemCoverCss(cur.ahead) ?? zoneSleeveCss(api, music, 120)}
            ms={700}
            render={(slot) => <span className="cx-mini-cov-art" style={{ backgroundImage: slot.cover }} />}
          />
        </span>
        <span className="cx-mini-meta">
          <span className="cx-mini-titlebox">
            {gone && (
              <span className="cx-mini-title cx-out" key={gone.id} aria-hidden="true">
                {gone.value}
              </span>
            )}
            <span className="cx-mini-title cx-in" key={title}>
              {title}
            </span>
          </span>
          <span className="cx-mini-sub">{[cur.artist, cur.via].filter(Boolean).join(' · ') || cur.name}</span>
        </span>
      </button>

      <button
        type="button"
        className="cx-mini-play"
        aria-label={cur.isPlaying ? t('browse.pause') : t('browse.play')}
        onClick={() => void (cur.isPlaying ? api.pause(music.id) : api.play(music.id))}
      >
        {cur.isPlaying ? <PauseGlyph size={15} /> : <PlayGlyph size={15} />}
      </button>
    </div>
  );
}
