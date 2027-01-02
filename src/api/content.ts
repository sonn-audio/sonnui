/**
 * Content browsing: `/services`, `/browse[/{id}]`, `/items/{id}` and `/search`.
 *
 * An `id` is opaque — the same rule as `ApiSource.id`. It may be stored and handed back, but
 * never parsed: its internal form (`b1.c.album.…`) is the server's business and explicitly not
 * part of the contract. Nothing above this file gets to look inside one.
 *
 * Three properties of the real API shape the interface, and each one removes work a client
 * would otherwise have to do:
 *
 *  - **`browsable` and `playable` are independent.** An album is both, an artist is both, a
 *    category is neither-but-openable. So "what does a tap do" is read off the item instead of
 *    inferred from its `kind` — which is what makes a single row component correct everywhere.
 *  - **`total` can be `null`,** meaning the provider genuinely cannot say. That is not the same
 *    as zero, and a client must page until it gets fewer items than it asked for rather than
 *    trusting a count that does not exist.
 *  - **Search is per-kind and per-service.** `searchableKinds` says what a provider can answer,
 *    so a kind is skipped rather than asked-and-ignored, and `services[].failed` says which
 *    provider let you down instead of silently returning less.
 */
import type { ApiRecord } from './types';
import { t } from '@/i18n';
import { ApiError, type ApiClient } from './client';

/**
 * What a row is. Open set — the server documents `unknown` as the escape hatch, so this must
 * never be switched on exhaustively.
 */
export type ContentKind =
  | 'track'
  | 'album'
  | 'artist'
  | 'playlist'
  | 'radio'
  | 'show'
  | 'episode'
  | 'category'
  | 'folder'
  | 'unknown'
  // eslint-disable-next-line @typescript-eslint/ban-types
  | (string & {});

/** One row in a listing or a search result. */
export interface ContentItem {
  /** Opaque. Hand back to browse, items, or play. Never parse it. */
  id: string;
  name: string;
  kind: ContentKind;
  /** Whether `browse(id)` will list anything inside it. */
  browsable: boolean;
  /** Whether it can be handed to `play`. */
  playable: boolean;
  /** The provider under its own name — `applemusic`, never a bridge disguise. */
  service: string;
  artist?: string;
  album?: string;
  /** One line that is neither: what a station plays now, or its slogan. */
  subtitle?: string;
  /** Seconds, when known. */
  duration?: number;
  coverUrl?: string;
  animatedCoverUrl?: string;
  /** Of a track on an album: how good it plays here. Absent for lossy, and where nobody says. */
  quality?: 'high-res' | 'lossless';
}

/** A page of children. */
export interface ContentListing {
  /** The container that was listed, or null at the root, which has no id of its own. */
  container: ContentItem | null;
  items: ContentItem[];
  sections?: ContentSection[];
  start: number;
  /**
   * How many children the container holds, or **null when the provider cannot say**.
   * Null is not zero: page until a request returns fewer items than its limit.
   */
  total: number | null;
}

export interface ContentSection {
  id: string;
  name: string;
  items: ContentItem[];
}

/**
 * The story around an item — an artist's biography, an album's context, the names beside it.
 *
 * A **proposed** surface: `GET /items/{id}/about`, answered 404 until the server can enrich
 * (see `docs/PROPOSAL-item-about.md`). The enrichment itself belongs server-side — the way
 * Music Assistant leans on TheAudioDB and Plexamp on Plex's metadata service — because an API
 * key cannot ship in a public web bundle, one server cache serves every panel in the house, and
 * a client on a LAN without internet still gets whatever the server has stored. The player
 * renders what arrives and renders nothing when nothing does; absence is the documented
 * default, not an error.
 */
export interface ContentAbout {
  /** Prose about the item, plain text, paragraphs split on blank lines. Null when there is none. */
  description: string | null;
  /** Related items — full `ContentItem`s, openable and playable like any others. */
  similar: ContentItem[];
  /** Who wrote the prose, for the attribution cloud sources require. */
  source: { name: string; url: string | null } | null;
}

/** Search results, bucketed by kind. */
export interface ContentSearchResult {
  query: string;
  /** A kind absent here was not searched — see `ContentService.searchableKinds`. */
  items: Partial<Record<ContentKind, ContentItem[]>>;
  /** Which services answered, and which failed. */
  services: Array<{ service: string; failed?: boolean }>;
}

/** The kinds the catalogue is made of. A station is `radio`, as everywhere else. */
export type CatalogueKind = 'album' | 'artist' | 'playlist' | 'track' | 'radio';

/**
 * One row of the catalogue: something the house has, in every service that has it.
 *
 * The row's own fields are the first version's — the one a press opens and plays. `versions` is
 * there only when more than one service holds it, and lists them all, first choice first.
 */
export interface CatalogueItem extends ContentItem {
  versions?: Array<{ service: string; id: string }>;
  /** When it came into the collection, as ISO time — only where a service says when. */
  addedAt?: string;
  /** In the list of what the house owns: how it has it. */
  owned?: OwnedItem;
}

/**
 * What the catalogue holds, and how current that is.
 *
 * The server reads every service through in the background and answers from what it has, so
 * `building` is not "empty": it says the counts may still move, and `collection.changed` on the
 * event stream says when they have.
 */
export interface Catalogue {
  state: 'building' | 'ready';
  /** When the oldest part was read; null until every service has been read once. */
  updatedAt: string | null;
  /** One entry per kind, each counted once however many services hold it. */
  kinds: Array<{ kind: CatalogueKind; total: number }>;
  services: Array<{
    service: string;
    name: string;
    updatedAt: string | null;
    /** How many of each kind this service holds on its own. */
    kinds: Record<CatalogueKind, number>;
    /** It would not answer last time; what is listed of it is from before. */
    failed?: true;
    truncated?: true;
  }>;
}

/** One divider card of a catalogue list: a letter, or `#` for what is not filed under one. */
export interface CatalogueLetter {
  letter: string;
  /** Where its first row stands in the whole list. */
  start: number;
  count: number;
}

/** A page of one kind of the catalogue. `total` is always a real count. */
export interface CataloguePage {
  kind: CatalogueKind;
  items: CatalogueItem[];
  start: number;
  total: number;
  /** The divider cards of the whole list, not of this page: how a page knows where W is. */
  letters: CatalogueLetter[];
  state: 'building' | 'ready';
}

/** How the house has an album of its own: on a record, on a disc, or as files. */
export type OwnedMedium = 'lp' | 'cd' | 'file';
export type OwnedSort = 'name' | 'artist' | 'played' | 'longest' | 'clicks';

/** An album the house owns, once however many ways it has it. */
export interface OwnedItem {
  /** Stands for the row; what opens and plays is `file`. */
  id: string;
  name: string;
  artist: string;
  coverUrl: string | null;
  media: OwnedMedium[];
  /** The LPs and CDs, the last one played first. */
  records: Array<{ inputId: string; medium: 'lp' | 'cd'; record: ApiRecord }>;
  file?: CatalogueItem;
}

export interface OwnedPage {
  items: OwnedItem[];
  start: number;
  total: number;
  /** How many of each there are, whatever the page is narrowed to. */
  media: Record<OwnedMedium, number>;
  letters: CatalogueLetter[];
  state: 'building' | 'ready';
}

export interface CatalogueQuery {
  /** Narrow to these services, before merging. Omit for all of them. */
  services?: string[];
  /** `added` is newest first; what no service dates follows it by name, without `addedAt`. */
  sort?: 'name' | 'artist' | 'added';
  start?: number;
  limit?: number;
}

/**
 * One shelf of the discover page: what a service puts forward under one name.
 *
 * `services` says whose it is; more than one means two services carry a shelf of this name and
 * the server took their sleeves in turn. `folder` is there only when the shelf is the beginning
 * of one folder of one service — browse it for the rest.
 */
export interface DiscoverShelf {
  id: string;
  name: string;
  services: string[];
  folder?: string;
  items: CatalogueItem[];
}

/** What the services put forward, as one page. Composed by the server; nothing is merged here. */
export interface Discover {
  updatedAt: string | null;
  shelves: DiscoverShelf[];
  /** Every service with a catalogue to put anything forward from, asked or not. */
  services: Array<{ service: string; name: string; updatedAt: string | null; failed?: true }>;
}

/** A station the house keeps: the station as it is listed anywhere, and the id to let it go by. */
export interface StationFavorite extends ContentItem {
  favoriteId: string;
}

/** The radio as one page. What comes from TuneIn is null or empty when that does not answer. */
export interface Radio {
  favorites: StationFavorite[];
  /** What this country listens to; the folder is named after the country. */
  popular: { folder: ContentItem; items: ContentItem[] } | null;
  /** The genres of music, and the folder they are in; not there on a server from before them. */
  genres?: { folder: ContentItem; items: ContentItem[] } | null;
  /** The ways into everything else: near you, music, by place. */
  browse: ContentItem[];
  shelves: Array<{ folder: ContentItem; items: ContentItem[]; total: number | null }>;
}

/** A configured content service, with what it can actually do. */
export interface ContentService {
  id: string;
  name: string;
  /** The id to browse this service's top level. */
  rootId: string;
  /** Which kinds its search returns. Empty means it cannot search at all. */
  searchableKinds: ContentKind[];
}

export type SearchOptions = {
  /** Narrow to these kinds. Omit for everything the services support. */
  kinds?: ContentKind[];
  /** Narrow to these services. Omit to ask all of them. */
  services?: string[];
  limit?: number;
};

/**
 * What a player needs from a content surface.
 *
 * `item()` is the one that earns its place: a client that deep-links, restores a stored id or
 * receives one from elsewhere has no parent listing to take a name from. The server calls it
 * the capability neither Loxone nor Music Assistant has, and it is what lets a favourite or a
 * queue entry be displayed in place rather than only while playing.
 */
export interface ContentSource {
  /** Whether this server has a content API at all. */
  readonly available: boolean;
  services(): Promise<ContentService[]>;
  /** The root listing (the services) when `id` is omitted, otherwise that container's children. */
  browse(id?: string, offset?: number, limit?: number): Promise<ContentListing>;
  /** Describes one id without browsing its parent. Null when it no longer resolves. */
  item(id: string): Promise<ContentItem | null>;
  /** The story around an id. Null whenever the server has none to tell — the common case. */
  about(id: string): Promise<ContentAbout | null>;
  search(query: string, opts?: SearchOptions): Promise<ContentSearchResult>;
}

/** The empty listing, so callers never branch on null. */
const EMPTY_LISTING: ContentListing = { container: null, items: [], start: 0, total: 0 };

/**
 * `ContentSource` over the real endpoints.
 *
 * Thin on purpose: the wire shapes are already what a UI wants, so there is nothing to
 * normalise. The only judgement here is on failure — a provider timing out mid-browse should
 * leave the UI empty rather than thrown, since a browse tree is a place you navigate out of.
 * The one exception is a service that *refused*: the server says so with `502
 * service-unavailable`, and that goes through, because a dead Spotify token drawn as a library
 * with nothing in it sends a person to the wrong place.
 */
export class HttpContentSource implements ContentSource {
  readonly available = true;

  constructor(private readonly api: ApiClient) {}

  services(): Promise<ContentService[]> {
    return this.api.getServices();
  }

  async browse(id?: string, offset = 0, limit = 100): Promise<ContentListing> {
    try {
      return await this.api.browse(id, offset, limit);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'service-unavailable') {
        throw error;
      }
      return EMPTY_LISTING;
    }
  }

  async item(id: string): Promise<ContentItem | null> {
    try {
      return await this.api.item(id);
    } catch {
      // A 404 means the id no longer resolves, which is a normal outcome for a stored id.
      return null;
    }
  }

  about(id: string): Promise<ContentAbout | null> {
    // 404 handling lives in the client method: "nothing to tell" is that route's ordinary answer.
    return this.api.itemAbout(id);
  }

  async search(query: string, opts: SearchOptions = {}): Promise<ContentSearchResult> {
    try {
      return await this.api.search(query, opts);
    } catch {
      return { query, items: {}, services: [] };
    }
  }
}

/**
 * Stands in when the server has no content API.
 *
 * Kept even though `/api/v1` now has one: a player may be pointed at an older server, and
 * reporting emptiness lets the zone half — which is complete on its own — keep working.
 */
export class UnavailableContentSource implements ContentSource {
  readonly available = false;
  get reason(): string {
    return t('content.unavailable');
  }

  async services(): Promise<ContentService[]> {
    return [];
  }

  async browse(): Promise<ContentListing> {
    return EMPTY_LISTING;
  }

  async item(): Promise<ContentItem | null> {
    return null;
  }

  async about(): Promise<ContentAbout | null> {
    return null;
  }

  async search(query = ''): Promise<ContentSearchResult> {
    return { query, items: {}, services: [] };
  }
}
