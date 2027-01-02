/**
 * The `/api/v1` HTTP client.
 *
 * One method per endpoint, and *only* endpoints that exist — no `/admin/api`, no port
 * 7091, no undocumented back doors. That is deliberate: this player doubles as the test
 * of whether the public contract is complete, and a private fallback smuggled in here
 * would hide exactly the gap we are looking for. Anything the API cannot do is reported
 * to the server rather than worked around here.
 *
 * Reading live state does **not** happen here — that is `events.ts`. This class is the
 * command surface plus the collection reads (queue, favourites, recents) that SSE does
 * not carry.
 */
import { language } from '@/i18n';
import { CLIENT_LABEL } from './identity';
import type {
  Catalogue,
  CatalogueKind,
  CataloguePage,
  CatalogueQuery,
  Discover,
  OwnedMedium,
  OwnedPage,
  OwnedSort,
  ContentAbout,
  ContentItem,
  ContentListing,
  ContentSearchResult,
  ContentService,
  Radio,
  StationFavorite,
  SearchOptions,
} from './content';
import type {
  ApiForNowItem,
  ApiListening,
  ApiListeningPeriod,
  ApiAlertRequest,
  ApiDisc,
  ApiRecord,
  ApiRecordAbout,
  ApiDestination,
  ApiLocalDestination,
  ApiPlaylist,
  ApiFavorite,
  ApiFavorites,
  ApiGroupResult,
  ApiHealthReport,
  ApiInput,
  ApiInputType,
  ApiInputDetail,
  ApiSpeakerInput,
  ApiQueue,
  ApiReadyReport,
  ApiRecents,
  ApiRepeatMode,
  ApiSession,
  ApiZoneEqualizer,
  ApiZoneState,
} from './types';

/**
 * A `4xx`/`5xx` from the API, carrying the server's own error code.
 *
 * The contract documents a closed-ish set of codes (`zone-not-found`, `invalid-volume`,
 * …), so `code` is what the UI branches on; `status` is kept for the cases where the
 * code is absent (a proxy error, an HTML 502).
 */
/** How an item stands to the library of its account; `own` is a playlist the account made itself. */
export type LibraryState = { inLibrary: boolean; own: boolean };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
    /** The rest of the server's body — `service-unavailable` names the service and the reason. */
    readonly details: Record<string, unknown> = {},
  ) {
    super(message ?? code);
    this.name = 'ApiError';
  }
}

/** How long a command may take before we give up on it. */
const REQUEST_TIMEOUT_MS = 10_000;
/** A sign-in or a share the server tries out before it answers: it talks to somebody else first. */
const TRYING_TIMEOUT_MS = 45_000;
/** An update: the server downloads and installs before it answers. */
const UPDATE_TIMEOUT_MS = 10 * 60_000;

/** TuneIn names its folders in the language asked for: the one on the screen, not the browser's. */
const inLanguage = (): Record<string, string> => ({ 'Accept-Language': language() });

/**
 * Whether a body is the about panel's own shape.
 *
 * The one route this client checks rather than trusts, because it is the one route that may not
 * exist: a proposed surface is answered by servers that predate it, and a wrong 200 there costs
 * a crash instead of a missing panel. `similar` is the field the page indexes into, so it is the
 * field that decides — a body without it is not an about, whatever else it is.
 */
function isAbout(body: unknown): body is ContentAbout {
  if (typeof body !== 'object' || body === null) {
    return false;
  }
  return Array.isArray((body as Partial<ContentAbout>).similar);
}

export class ApiClient {
  /** Absolute base without a trailing slash, e.g. `http://host:7090`. */
  private readonly origin: string;

  /**
   * Asks for the admin's password when the rights to manage the server ran out, which they do some
   * hours after it was given while the player stays signed in. Answers whether it was given. `Root`'s.
   */
  askRights: (() => Promise<boolean>) | null = null;

  constructor(origin: string) {
    this.origin = origin.replace(/\/+$/, '');
  }

  /** Where `/api/v1` lives, for building URLs the UI needs directly (cover art). */
  get base(): string {
    return `${this.origin}/api/v1`;
  }

  /** A file the server serves itself, outside the API: an alert sound. */
  fileUrl(path: string): string {
    return `${this.origin}${path.startsWith('/') ? '' : '/'}${path}`;
  }

  // --- reading ---------------------------------------------------------------

  async getZones(): Promise<ApiZoneState[]> {
    const { zones } = await this.request<{ zones: ApiZoneState[] }>('GET', '/zones');
    return zones;
  }

  getZone(zoneId: number): Promise<ApiZoneState> {
    return this.request('GET', `/zones/${zoneId}`);
  }

  /** Server-level, not per zone: an input is selectable from anywhere. */
  async getInputs(): Promise<ApiInput[]> {
    const { inputs } = await this.request<{ inputs: ApiInput[] }>('GET', '/inputs');
    return inputs;
  }

  /** The inputs of a zone's own speaker; none from a server that does not know of them yet. */
  async getSpeakerInputs(zoneId: number): Promise<ApiSpeakerInput[]> {
    const { inputs } = await this.request<{ inputs: ApiSpeakerInput[] }>('GET', `/zones/${zoneId}/inputs`);
    return inputs;
  }

  /** One input with what lies in or on it, also while nothing listens to it. */
  getInput(id: string): Promise<ApiInputDetail> {
    return this.request<ApiInputDetail>('GET', `/inputs/${encodeURIComponent(id)}`);
  }

  // --- destinations ----------------------------------------------------------

  /**
   * Everywhere audio can be sent: the configured zones, plus **your own** local destination.
   *
   * `clientId` is what makes a tab visible to itself. The list is otherwise zones only — a
   * browser tab is not a room, so it appears in nobody else's list, not in `GET /zones`, and not
   * in the event stream. Send nothing and you get the zones.
   */
  async getDestinations(clientId?: string): Promise<ApiDestination[]> {
    const { destinations } = await this.request<{ destinations: ApiDestination[] }>(
      'GET',
      '/destinations',
      undefined,
      clientId ? { 'X-Sonn-Client-Id': clientId } : undefined,
    );
    return destinations;
  }

  /**
   * Registers this client as somewhere audio can be sent, and returns how to connect.
   *
   * Pass a previously-issued `clientId` to reclaim the same registration. That is what a page
   * reload needs: without it every refresh leaves an orphan destination behind until it times
   * out, which is visible to everyone else browsing the destination list.
   */
  registerLocalDestination(name: string, clientId?: string): Promise<ApiLocalDestination> {
    return this.request('POST', '/destinations/local', {
      name,
      // What this app is, for the admin: `name` is what its own user reads.
      client: CLIENT_LABEL,
      ...(clientId ? { clientId } : {}),
    });
  }

  /** Removes a local destination early. Refuses a configured zone — not this route's to delete. */
  unregisterLocalDestination(id: string): Promise<void> {
    return this.command('DELETE', `/destinations/local/${encodeURIComponent(id)}`);
  }

  /**
   * Transport on a destination rather than a zone.
   *
   * The same verbs as their `/zones/{id}/…` counterparts, and for a configured zone the same
   * thing — the id *is* the zone id. Needed because a local destination has no zone, so
   * `/zones/9000/play` would 404.
   */
  playDestination(id: string, uri?: string): Promise<void> {
    return this.command('POST', `/destinations/${encodeURIComponent(id)}/play`, uri ? { uri } : undefined);
  }

  pauseDestination(id: string): Promise<void> {
    return this.command('POST', `/destinations/${encodeURIComponent(id)}/pause`);
  }

  setDestinationVolume(id: string, volume: number): Promise<void> {
    return this.command('PUT', `/destinations/${encodeURIComponent(id)}/volume`, {
      volume: Math.round(volume),
    });
  }

  // --- content ---------------------------------------------------------------

  /** The configured content services, each with what it can actually search. */
  async getServices(): Promise<ContentService[]> {
    const { services } = await this.request<{ services: ContentService[] }>('GET', '/services');
    return services;
  }

  /**
   * Lists a container's children, or the services themselves when `id` is omitted.
   *
   * Paginates on **`offset`**, not `start` — the one place the content routes differ from the
   * zone collections, which take `start`. Worth not papering over: a client that sends the
   * wrong one silently gets page one forever.
   */
  browse(id?: string, offset = 0, limit = 100): Promise<ContentListing> {
    const path = id ? `/browse/${encodeURIComponent(id)}` : '/browse';
    return this.request(`GET`, `${path}?offset=${offset}&limit=${limit}`, undefined, inLanguage());
  }

  /** The radio as one page; null from a server older than the route. */
  async getRadio(): Promise<Radio | null> {
    try {
      return await this.request<Radio>('GET', '/radio', undefined, inLanguage());
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /** Keep a station for the house, as it was listed. */
  keepStation({ id, name, coverUrl }: ContentItem): Promise<StationFavorite> {
    return this.request('POST', '/radio/favorites', { id, name, ...(coverUrl ? { coverUrl } : {}) });
  }

  dropStation(favoriteId: string): Promise<void> {
    return this.request('DELETE', `/radio/favorites/${encodeURIComponent(favoriteId)}`);
  }

  /** Describes one id without browsing its parent — the deep-link / stored-id case. */
  item(id: string): Promise<ContentItem> {
    return this.request('GET', `/items/${encodeURIComponent(id)}`);
  }

  /**
   * The story around an id — a biography, related items — when the server can tell one.
   *
   * A **proposed** route (`docs/PROPOSAL-item-about.md`): the server enriches from a cloud
   * metadata service and caches; this player renders whatever arrives. 404 is the ordinary
   * answer — an older server, no enrichment configured, an item nobody has written about — so it
   * resolves null the way `waveform` does, rather than throwing over a page that renders fine
   * without it.
   */
  async itemAbout(id: string): Promise<ContentAbout | null> {
    try {
      const body = await this.request<unknown>('GET', `/items/${encodeURIComponent(id)}/about`);
      // A proposed route is one a server may not have, and "does not have it" has been spelled
      // more than one way: a server whose `/items/{id}` route matched greedily answered 200 with
      // the *item* instead, whose shape has no `similar` — and a page that trusted the type
      // crashed on the panel it was about to skip. So the shape is checked rather than declared:
      // anything that is not an about is the same nothing a 404 is.
      return isAbout(body) ? body : null;
    } catch {
      return null;
    }
  }

  /**
   * Searches across services, grouped by kind.
   *
   * `kinds` is more than a filter: a provider that cannot search a kind is skipped for it
   * rather than asked and ignored, so narrowing genuinely costs less.
   */
  search(query: string, opts: SearchOptions = {}): Promise<ContentSearchResult> {
    const params = new URLSearchParams({ q: query });
    if (opts.kinds?.length) {
      params.set('kind', opts.kinds.join(','));
    }
    if (opts.services?.length) {
      params.set('service', opts.services.join(','));
    }
    if (opts.limit) {
      params.set('limit', String(opts.limit));
    }
    return this.request('GET', `/search?${params.toString()}`);
  }

  /**
   * What the house has across every service, counted per kind.
   *
   * Null from a server that keeps no catalogue — one older than the route — so the page can say
   * so instead of drawing a collection of nothing.
   */
  async getCatalogue(): Promise<Catalogue | null> {
    try {
      return await this.request<Catalogue>('GET', '/collection');
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /** A page of one kind of the catalogue, merged across services and in order. */
  getCataloguePage(kind: CatalogueKind, query: CatalogueQuery = {}): Promise<CataloguePage> {
    const params = new URLSearchParams({
      start: String(query.start ?? 0),
      limit: String(query.limit ?? 100),
    });
    if (query.services?.length) {
      params.set('service', query.services.join(','));
    }
    if (query.sort) {
      params.set('sort', query.sort);
    }
    return this.request('GET', `/collection/${kind}?${params.toString()}`);
  }

  /**
   * How an item stands to the library of its account. Null where there is none for it; a service
   * that would not say reads as not in it, so putting it in can still be tried.
   */
  async getLibraryState(itemId: string): Promise<LibraryState | null> {
    try {
      return await this.request<LibraryState>('GET', `/items/${encodeURIComponent(itemId)}/library`);
    } catch (error) {
      return error instanceof ApiError && error.status === 404 ? null : { inLibrary: false, own: false };
    }
  }

  setInLibrary(itemId: string, wanted: boolean): Promise<void> {
    return this.command(wanted ? 'PUT' : 'DELETE', `/items/${encodeURIComponent(itemId)}/library`);
  }

  /** What the house owns: its LPs, its CDs and the albums in its own files. Null from a server older than the route. */
  async getOwned(query: { medium?: OwnedMedium | null; /** One part of the library: `local` or a share's id. */ storage?: string | null; sort?: OwnedSort; start?: number; limit?: number } = {}): Promise<OwnedPage | null> {
    const params = new URLSearchParams({ sort: query.sort ?? 'name', start: String(query.start ?? 0), limit: String(query.limit ?? 100) });
    if (query.medium) {
      params.set('medium', query.medium);
    }
    if (query.storage) {
      params.set('storage', query.storage);
    }
    try {
      return await this.request<OwnedPage>('GET', `/owned?${params.toString()}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * What the services put forward, as one page of shelves; narrowed when services are named.
   *
   * Null from a server older than the route, as for the catalogue.
   */
  async getDiscover(services?: string[]): Promise<Discover | null> {
    try {
      const query = services?.length ? `?service=${encodeURIComponent(services.join(','))}` : '';
      return await this.request<Discover>('GET', `/discover${query}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  getPlaylists(start = 0, limit = 100): Promise<{ items: ApiPlaylist[]; total: number }> {
    return this.request('GET', `/playlists?offset=${start}&limit=${limit}`);
  }

  createPlaylist(name: string): Promise<ApiPlaylist> {
    return this.request('POST', '/playlists', { name });
  }

  renamePlaylist(id: string, name: string): Promise<ApiPlaylist> {
    return this.request('PATCH', `/playlists/${encodeURIComponent(id)}`, { name });
  }

  deletePlaylist(id: string): Promise<void> {
    return this.command('DELETE', `/playlists/${encodeURIComponent(id)}`);
  }

  addToPlaylist(id: string, itemId: string): Promise<void> {
    return this.command('POST', `/playlists/${encodeURIComponent(id)}/items`, { id: itemId });
  }

  removeFromPlaylist(id: string, position: number): Promise<void> {
    return this.command('DELETE', `/playlists/${encodeURIComponent(id)}/items`, { position });
  }

  movePlaylistItem(id: string, from: number, to: number): Promise<void> {
    return this.command('PATCH', `/playlists/${encodeURIComponent(id)}/items`, { from, to });
  }

  getQueue(zoneId: number, start = 0, limit = 100): Promise<ApiQueue> {
    return this.request('GET', `/zones/${zoneId}/queue?start=${start}&limit=${limit}`);
  }

  getFavorites(zoneId: number, start = 0, limit = 50): Promise<ApiFavorites> {
    return this.request('GET', `/zones/${zoneId}/favorites?start=${start}&limit=${limit}`);
  }

  getRecents(zoneId: number, start = 0, limit = 50): Promise<ApiRecents> {
    return this.request('GET', `/zones/${zoneId}/recents?start=${start}&limit=${limit}`);
  }

  /** What the house would want to hear now. None from a server that does not say. */
  async forNow(): Promise<ApiForNowItem[]> {
    try {
      return (await this.request<{ items: ApiForNowItem[] }>('GET', '/for-now')).items;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return [];
      throw err;
    }
  }

  /** What the house listened to. Null from a server that does not keep it. */
  async listening(period: ApiListeningPeriod): Promise<ApiListening | null> {
    try {
      return await this.request<ApiListening>('GET', `/listening?period=${period}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  }

  /** Whether the server keeps what the house listens to. */
  listeningKept(): Promise<{ enabled: boolean }> {
    return this.admin('GET', '/listening');
  }

  setListeningKept(enabled: boolean): Promise<{ enabled: boolean }> {
    return this.admin('POST', '/listening', { enabled });
  }

  /** Forgets all of it. */
  clearListening(): Promise<{ enabled: boolean }> {
    return this.admin('DELETE', '/listening');
  }

  getEqualizer(zoneId: number): Promise<ApiZoneEqualizer> {
    return this.request('GET', `/zones/${zoneId}/equalizer`);
  }

  getHealth(): Promise<ApiHealthReport> {
    return this.request('GET', '/health');
  }

  /**
   * The cheap readiness probe. Resolves `ready: false` on a 503 rather than throwing —
   * "not ready yet" is an answer, not a failure, and the caller polls on it.
   */
  async getReady(): Promise<ApiReadyReport> {
    try {
      return await this.request<ApiReadyReport>('GET', '/ready');
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        return { ready: false, phase: 'starting' };
      }
      throw err;
    }
  }

  /**
   * A stable URL for whatever a zone is playing, which follows the music instead of
   * changing per track.
   *
   * `cacheKey` exists because that stability is also the problem: the url does not change
   * when the picture does, so a browser holds the previous track's image. Vary it with
   * something that moves per track (`track.coverUrl` is the value the contract suggests)
   * and unknown parameters are ignored by the server.
   */
  coverUrl(zoneId: number, opts: { size?: number; cacheKey?: string } = {}): string {
    const params = new URLSearchParams();
    if (opts.size) {
      params.set('size', String(opts.size));
    }
    if (opts.cacheKey) {
      params.set('v', opts.cacheKey);
    }
    const query = params.toString();
    return `${this.base}/zones/${zoneId}/cover${query ? `?${query}` : ''}`;
  }

  /**
   * The prepared shape of a track, or null when the server has none.
   *
   * Null carries two situations the caller cannot separate and does not need to: this audio can never
   * have one (a streaming service hands its audio over as it plays, so there is nothing to scan ahead
   * of time), or it does not have one *yet* — asking is what starts the decode, and a second ask a
   * moment later gets it. So a caller retries once and then stops, rather than treating the first null
   * as final or polling forever.
   *
   * Keyed by the audio, not by the room: the same track has the same shape everywhere, so this URL is
   * cacheable per track and the server marks it as such.
   */
  async waveform(uri: string): Promise<number[] | null> {
    try {
      const result = await this.request<{ buckets: number[] }>(
        'GET',
        `/waveform?uri=${encodeURIComponent(uri)}`,
      );
      return Array.isArray(result?.buckets) ? result.buckets : null;
    } catch {
      // 404 is the normal answer for "no shape", not an error worth surfacing.
      return null;
    }
  }

  // --- signing in -----------------------------------------------------------

  /**
   * Who this browser is signed in as. The session rides in a cookie the server sets, so these
   * three are all there is to it: nothing is kept here.
   */
  getSession(): Promise<ApiSession> {
    return this.request('GET', '/auth/session');
  }

  signIn(username: string, password: string): Promise<ApiSession> {
    return this.request('POST', '/auth/login', { username, password });
  }

  signOut(): Promise<void> {
    return this.request('POST', '/auth/logout');
  }

  // --- managing the server ---------------------------------------------------

  /*
   * Managing the server is not `/api/v1`'s: it goes through the admin API, as the admin UI's does,
   * which takes an admin's player session and stands open on a server nobody has set up yet. Only
   * what the player does is here; a new server's first run so far.
   */

  /** Starts the Loxone side, so a Miniserver can find the server and pair, or stops it again. */
  setLoxone(enabled: boolean): Promise<void> {
    return this.admin('POST', '/setup/loxone', { enabled });
  }

  /** Home Assistant: the ones on the network, how the integration stands, and its areas. */
  homeAssistant(): Promise<HomeAssistantStatus> {
    return this.admin('GET', '/homeassistant');
  }

  /** Begins the sign-in at Home Assistant: the address the browser goes to, and comes back from. */
  async connectHomeAssistant(url: string, returnTo: string, rooms: boolean): Promise<string> {
    return (await this.admin<{ authorize: string }>('POST', '/homeassistant/connect', { url, returnTo, rooms })).authorize;
  }

  /** What the browser came back with. The server signs in with it, which may take a moment. */
  finishHomeAssistant(code: string, state: string): Promise<HomeAssistantStatus> {
    return this.admin('POST', '/homeassistant/finish', { code, state }, 30_000);
  }

  /** The areas that are rooms, all of them: one left out is a room no longer. */
  chooseAreas(areas: string[]): Promise<HomeAssistantStatus> {
    return this.admin('POST', '/homeassistant/rooms', { areas });
  }

  /** How far the rooms are from being media players there. Not for polling: it asks a lot of Home Assistant. */
  homeAssistantPlayers(): Promise<HomeAssistantPlayers> {
    return this.admin('GET', '/homeassistant/players', undefined, 30_000);
  }

  /** Takes the step it stands at. Installing downloads there, which may take a while. */
  takePlayersStep(step: 'install' | 'restart' | 'add'): Promise<HomeAssistantPlayers> {
    return this.admin('POST', '/homeassistant/players', { step }, 180_000);
  }

  /** Whether its areas are the rooms, on the connection there is. The rooms are players there either way. */
  supplyRooms(rooms: boolean): Promise<HomeAssistantStatus> {
    return this.admin('POST', '/homeassistant/supplies', { rooms });
  }

  /** Leaves Home Assistant; the rooms stay. */
  leaveHomeAssistant(): Promise<void> {
    return this.admin('DELETE', '/homeassistant');
  }

  /**
   * Whether the rooms are set up here: on, the admin adds them; off, there are none and apps fetch
   * the music from the server. Loxone, when it is connected, supplies them either way.
   */
  setManagedPlayers(managedPlayers: boolean): Promise<void> {
    return this.admin('POST', '/config/system', { audioserver: { managedPlayers } });
  }

  /** A new server's first account, an admin. Signing in to listen is a sign-in after it. */
  makeFirstAccount(username: string, password: string): Promise<void> {
    return this.admin('POST', '/auth/setup', { username, password });
  }

  /** Empties the configuration, the Miniserver's pairing included; the server is new after a restart. */
  clearConfig(): Promise<void> {
    return this.admin('POST', '/config/clear');
  }

  /** Starts the server again, so it comes up from the configuration as it now is. */
  restartServer(): Promise<void> {
    return this.admin('POST', '/setup/restart');
  }

  /**
   * Starts the engine again in the running server: what plays stops for a few seconds and the rooms
   * come back from the configuration. Answers once it is back.
   */
  reinitialize(): Promise<void> {
    return this.admin('POST', '/setup/reinitialize');
  }

  /** The voice announcements are spoken in, as a whole; what is left out takes its default. */
  saveVoice(tts: VoiceConfig): Promise<void> {
    return this.admin('POST', '/config/content', { tts });
  }

  /** The alert sounds that come with the server: the siren, the bell, the buzzer and the rest. */
  async alertSounds(): Promise<AlertSound[]> {
    const answer = await this.admin<{ alerts?: AlertSound[] }>('GET', '/alerts/files');
    return answer.alerts ?? [];
  }

  /** Puts a sound of one's own in place of a built-in one; `data` is the file in base64. */
  replaceAlertSound(id: string, data: string): Promise<void> {
    return this.admin('POST', `/alerts/files/${encodeURIComponent(id)}`, { data }, TRYING_TIMEOUT_MS);
  }

  /** Brings a replaced alert sound back to the one the server came with. */
  revertAlertSound(id: string): Promise<void> {
    return this.admin('POST', `/alerts/files/${encodeURIComponent(id)}/revert`, {});
  }

  /** A sound of one's own, for the Miniserver's `playeventfile`; stored under `Event_Sounds`. */
  uploadEventSound(filename: string, data: string): Promise<void> {
    return this.admin('POST', '/alerts/event-sounds/upload', { filename, data }, TRYING_TIMEOUT_MS);
  }

  /** How one track goes into the next, for every room: a fade of so many seconds (0 is none), and gapless. */
  setPlayback(change: { crossfadeSec?: number; gapless?: boolean }): Promise<void> {
    return this.admin('POST', '/config/system', { audioserver: change });
  }

  /**
   * Puts a configuration exported earlier in place. `dropped` names the accounts it held that this
   * server cannot open, because their passwords were sealed by the installation that exported them.
   */
  async importConfig(config: Record<string, unknown>): Promise<{ dropped: string[] }> {
    const answer = await this.admin<{ dropped?: string[] } | undefined>('POST', '/config/import', config);
    return { dropped: answer?.dropped ?? [] };
  }

  /** The stored configuration, as the admin UI reads it. */
  async serverConfig(): Promise<ServerConfig> {
    const answer = await this.admin<{ config?: ServerConfig }>('GET', '/config');
    return answer.config ?? {};
  }

  /** How apps and devices get at the music: each way in, whether it is open and what to give them. */
  async accessWays(): Promise<AccessWays> {
    const [config, subsonic, jellyfin] = await Promise.all([
      this.serverConfig(),
      this.admin<WayStatus>('GET', '/subsonic/status').catch(() => null),
      this.admin<WayStatus>('GET', '/jellyfin-access/status').catch(() => null),
    ]);
    const content = config.content ?? {};
    // The server's own address on the network, as it gives it to apps; the page's when it does not.
    const home = (subsonic?.url || this.origin || window.location.origin).replace(/\/+$/, '');
    return {
      dlna: { on: content.mediaServer?.enabled === true, name: content.mediaServer?.friendlyName || config.system?.audioserver?.name || null },
      subsonic: subsonic && { on: subsonic.enabled, url: subsonic.url },
      jellyfin: jellyfin && { on: jellyfin.enabled, url: jellyfin.url },
      webdav: { on: content.webdav?.enabled === true, url: `${home}/dav/` },
    };
  }

  /** Opens or closes one way in. */
  async setAccess(way: keyof AccessWays, enabled: boolean): Promise<void> {
    if (way === 'dlna') await this.admin('POST', '/config/content', { mediaServer: { enabled } });
    else if (way === 'webdav') await this.admin('POST', '/config/content', { webdav: { enabled } });
    else if (way === 'subsonic') await this.admin('POST', '/subsonic/config', { enabled });
    else await this.admin('POST', '/jellyfin-access/config', { enabled });
  }

  /** Where to sign in to Spotify; the account arrives in the configuration once that is done. */
  async spotifyLink(): Promise<string> {
    const { link } = await this.admin<{ link?: string }>('GET', '/spotify/accounts/link');
    if (!link) throw new ApiError(500, 'spotify-account-link-failed');
    return link;
  }

  /** The Spotify app this server signs accounts in through; set once, by whoever runs it. */
  async setSpotifyClientId(clientId: string): Promise<void> {
    await this.admin('POST', '/config/content', { spotify: { clientId: clientId.trim() || null } });
  }

  /** Unlinks a Spotify account from this server. */
  async removeSpotifyAccount(accountId: string): Promise<void> {
    await this.admin('DELETE', `/spotify/accounts/${encodeURIComponent(accountId)}`);
  }

  /** Takes a service's account out: Apple Music, Tidal, Amazon Music, Jellyfin or Subsonic. */
  async removeService(id: string): Promise<void> {
    await this.admin('DELETE', `/content/services/${encodeURIComponent(id)}`);
  }

  /** Spotify Soloist, the player every room plays Spotify through: its key, program and versions. */
  soloist(): Promise<SoloistStatus> {
    return this.admin('GET', '/spotify/soloist/status');
  }

  soloistSettings(change: { apiKey?: string; lossless?: boolean; takeOver?: boolean; autoUpdate?: boolean }): Promise<SoloistStatus> {
    return this.admin('POST', '/spotify/soloist/settings', change);
  }

  /** Puts a version kept on the server to use; that switches automatic updates off. */
  useSoloistVersion(version: string): Promise<SoloistStatus> {
    return this.admin('POST', '/spotify/soloist/builds/activate', { version });
  }

  /** The program, uploaded by hand: Spotify lets nobody pass it on. */
  uploadSoloist(file: File): Promise<SoloistStatus> {
    return this.admin('POST', '/spotify/soloist/binary', file, UPDATE_TIMEOUT_MS);
  }

  /**
   * Offers an account to the Spotify app, so it can be signed in to play: the server advertises a
   * device and someone picks it. `cancel` stops offering it.
   */
  async soloistSignIn(accountId: string, cancel = false): Promise<void> {
    await this.admin('POST', '/spotify/soloist/pair', { accountId, ...(cancel ? { cancel: true } : {}) });
  }

  /** The page that signs in to Apple Music, for a frame: see `AppleMusic` in `FirstMusic`. */
  appleMusicSignIn(): string {
    return `${this.origin}/admin/api/applemusic/auth`;
  }

  /** Apple Music in lossless, one sign-in for the whole server. */
  lossless(): Promise<LosslessStatus> {
    return this.admin('GET', '/applemusic/lossless');
  }

  /** Hands the server the sonn-fairplay package, or a newer one. */
  losslessPackage(file: File): Promise<LosslessStatus> {
    return this.admin('POST', '/applemusic/lossless/package', file, UPDATE_TIMEOUT_MS);
  }

  /** Answers once Apple wants its code, or when it is over. */
  losslessSignIn(email: string, password: string): Promise<LosslessStep> {
    return this.admin('POST', '/applemusic/lossless/login', { email, password }, TRYING_TIMEOUT_MS);
  }

  losslessCode(loginId: string, code: string): Promise<LosslessStep> {
    return this.admin('POST', '/applemusic/lossless/login/code', { loginId, code }, TRYING_TIMEOUT_MS);
  }

  async losslessCancel(loginId: string): Promise<void> {
    await this.admin('POST', '/applemusic/lossless/login/cancel', { loginId });
  }

  /** Off: the server forgets the Apple ID. */
  losslessOff(): Promise<LosslessStatus> {
    return this.admin('POST', '/applemusic/lossless/logout', {});
  }

  /** Adds a streaming service, or a server of one's own, to take music from. */
  addService(service: Record<string, unknown> & { provider: string; label: string }): Promise<void> {
    return this.admin('POST', '/content/services', service, TRYING_TIMEOUT_MS);
  }

  /**
   * Changes an account. The server keeps only what it is sent, so the account goes back whole with
   * the change over it; what a sign-in holds (Tidal's session, Amazon's registration, Jellyfin's) it
   * keeps by itself.
   */
  saveService(stored: StoredService, change: Record<string, unknown>): Promise<void> {
    return this.addService({ ...stored, ...change });
  }

  /**
   * Starts Tidal's sign-in on a device: a code to enter at link.tidal.com. For an account there
   * already, the server signs in with the client that account keeps.
   */
  tidalLogin(serviceId?: string): Promise<{ loginId: string; userCode: string; verificationUri: string; verificationUriComplete: string; interval: number }> {
    return this.admin('POST', '/tidal/login/start', { mode: 'device', ...(serviceId ? { serviceId } : {}) });
  }

  /**
   * Ends a Tidal session at once: an account's (`serviceId`), which stays signed out, or a sign-in
   * still waiting for its code (`loginId`), which is dropped.
   */
  async tidalLogout(who: { serviceId: string } | { loginId: string }): Promise<void> {
    await this.admin('POST', '/tidal/logout', who);
  }

  /** Whether the server brings the Tidal client to sign in with, or each account needs its own. */
  async tidalClient(): Promise<{ provided: boolean }> {
    const status = await this.admin<{ envConfigured?: boolean; source?: 'env' | 'bundled' | null }>('GET', '/tidal/client');
    return { provided: Boolean(status.source ?? status.envConfigured) };
  }

  tidalLoginStatus(loginId: string): Promise<{ state: 'pending' } | { state: 'done'; userName?: string } | { state: 'error'; message?: string }> {
    return this.admin('GET', `/tidal/login/status?loginId=${encodeURIComponent(loginId)}`);
  }

  async amazonStorefronts(): Promise<{ country: string; name: string }[]> {
    const { storefronts } = await this.admin<{ storefronts?: { country: string; name: string }[] }>('GET', '/amazonmusic/storefronts');
    return storefronts ?? [];
  }

  /** Amazon's sign-in cannot come back here: it hands out the page, and takes the address it ends on. */
  amazonLogin(country: string): Promise<{ loginId: string; url: string }> {
    return this.admin('POST', '/amazonmusic/login/start', { country });
  }

  amazonLoginFinish(loginId: string, url: string): Promise<{ loginId: string; accountName?: string }> {
    return this.admin('POST', '/amazonmusic/login/finish', { loginId, url }, TRYING_TIMEOUT_MS);
  }

  /** The yt-dlp behind every YouTube service: its version, and the newest there is. */
  ytdlpStatus(): Promise<YtDlpStatus> {
    return this.admin('GET', '/ytdlp/status');
  }

  updateYtdlp(): Promise<YtDlpStatus> {
    return this.admin('POST', '/ytdlp/update', undefined, UPDATE_TIMEOUT_MS);
  }

  /** Whether each YouTube Music account's cookie still signs in, and the PO Token helper and its plugin. */
  ytmusicStatus(): Promise<YtMusicStatus> {
    return this.admin('GET', '/ytmusic/status');
  }

  /** Asks again now whether an account's cookie signs in and its helper answers. */
  checkYtmusic(bridgeId: string): Promise<{ cookie: YtMusicStatus['bridges'][number]['cookie']; potServer: YtMusicStatus['bridges'][number]['potServer'] }> {
    return this.admin('POST', '/ytmusic/check', { bridgeId }, TRYING_TIMEOUT_MS);
  }

  installPotPlugin(): Promise<YtMusicStatus['potPlugin']> {
    return this.admin('POST', '/ytmusic/pot-plugin/install', undefined, UPDATE_TIMEOUT_MS);
  }

  /** MQTT: what is saved, with whether it is connected now and why not. */
  mqtt(): Promise<MqttStatus> {
    return this.admin('GET', '/mqtt/status');
  }

  /**
   * Changes MQTT; what is left out stays. A password left out is kept, an empty one cleared. The
   * answer is the status after the change, so whether the new broker connects shows at once.
   */
  saveMqtt(change: Partial<Omit<MqttStatus, 'hasPassword' | 'connected' | 'lastError' | 'published'>> & { password?: string }): Promise<MqttStatus> {
    return this.admin('POST', '/mqtt/config', change, TRYING_TIMEOUT_MS);
  }

  /** The radio that comes with the server; what is left out stays as it is. */
  saveRadio(radio: { radioParadise?: { enabled: boolean }; somaFm?: { enabled: boolean }; songCovers?: { enabled: boolean } }): Promise<void> {
    return this.admin('POST', '/config/content', { radio });
  }

  /** Puts the presets of a TuneIn account among the favourites; the name is not kept. */
  importTuneIn(username: string): Promise<{ presets: number; added: number; complete: boolean }> {
    return this.admin('POST', '/content/radio/tunein/import', { username }, TRYING_TIMEOUT_MS);
  }

  /** A stream by its address, among the favourites. */
  async addStation(station: { name: string; stream: string }): Promise<void> {
    await this.admin('POST', '/content/radio/custom', station);
  }

  /** Every line-in at once: the list as it should be. */
  saveLineIns(inputs: LineIn[]): Promise<void> {
    return this.admin('POST', '/config/inputs', { lineIn: { inputs } });
  }

  /** An input of a room's own speaker becomes one of the server, for every room. */
  shareLocalInput(zoneId: number, input: string): Promise<void> {
    return this.admin('POST', '/config/inputs/local', { zoneId, input });
  }

  /** The Sendspin clients that record, a Sonn Client's inputs among them. */
  async sendspinSources(): Promise<SendspinSource[]> {
    const answer = await this.admin<{ clients?: SendspinSource[] }>('GET', '/transports/sendspin/sources');
    return answer.clients ?? [];
  }

  /** The sources of the Bang & Olufsen products on the network that can be a line-in; none on a server that has no BeoLink. */
  async beolinkSources(): Promise<BeolinkSource[]> {
    const answer = await this.admin<{ sources?: BeolinkSource[] }>('GET', '/beolink/sources');
    return answer.sources ?? [];
  }

  /** Whether the line-ins and the radio are shared with the Bang & Olufsen products, to choose there. */
  async beolinkShares(): Promise<boolean> {
    return (await this.admin<{ sources?: boolean }>('GET', '/beolink/status')).sources === true;
  }

  /** The room that shows a CD changer in the Bang & Olufsen app, and whether it cannot as the ports for it are taken. */
  async beolinkSourceManager(): Promise<{ zoneId: number; refused: boolean } | null> {
    return (await this.admin<{ sourceManager?: { zoneId: number; refused: boolean } | null }>('GET', '/beolink/status')).sourceManager ?? null;
  }

  async shareOverBeolink(sources: boolean): Promise<void> {
    await this.admin('POST', '/beolink/config', { sources });
  }

  /** The library as a whole: whether it is being read (`status` 1), what it holds, when it was last read through. */
  libraryStatus(): Promise<LibraryStatus> {
    return this.admin('GET', '/content/library/status');
  }

  /** The shares on the network mounted into the library. */
  async libraryShares(): Promise<LibraryShare[]> {
    const answer = await this.admin<{ storages?: LibraryShare[] }>('GET', '/content/library/storages');
    return answer.storages ?? [];
  }

  /** What one share holds, as the library has read it. */
  shareStatus(id: string): Promise<Pick<LibraryStatus, 'trackCount' | 'albumCount' | 'artistCount'>> {
    return this.admin('GET', `/content/library/storages/${encodeURIComponent(id)}/status`);
  }

  /** A few of the sleeves in one part of the library. */
  async shareCovers(id: string, limit: number): Promise<string[]> {
    const { covers = [] } = await this.admin<{ covers?: Array<{ coverurl?: string }> }>('GET', `/content/library/storages/${encodeURIComponent(id)}/covers?limit=${limit}`);
    return covers.flatMap(({ coverurl }) => (coverurl ? [coverurl] : []));
  }

  /** Has the catalogue read every service again; `collection.changed` says when it has. */
  refreshCatalogue(): Promise<void> {
    return this.command('POST', '/collection/refresh', {});
  }

  /** Reads the library through again: the folder and every share. */
  rescanLibrary(): Promise<void> {
    return this.admin('POST', '/content/library/rescan');
  }

  /** Takes a share out of the library; its music goes with it. */
  removeShare(id: string): Promise<void> {
    return this.admin('DELETE', `/content/library/storages/${encodeURIComponent(id)}`);
  }

  /**
   * Changes a share in place; what is left out stays, an empty password too. The server mounts the
   * new details and puts the old ones back when they do not mount.
   */
  updateShare(id: string, change: Partial<Omit<LibraryShare, 'id'>> & { password?: string }): Promise<void> {
    return this.admin('PUT', `/content/library/storages/${encodeURIComponent(id)}`, change, TRYING_TIMEOUT_MS);
  }

  /** A page of what a part of the library holds: `local` is this server's folder, else a share's id. */
  browseLibrary(query: { kind: LibraryKind; storageId: string; q?: string; offset?: number; limit?: number }): Promise<LibraryPage> {
    const params = new URLSearchParams({ kind: query.kind, storageId: query.storageId });
    if (query.q) params.set('q', query.q);
    if (query.offset) params.set('offset', String(query.offset));
    if (query.limit) params.set('limit', String(query.limit));
    return this.admin('GET', `/content/library/browse?${params.toString()}`);
  }

  /**
   * Puts one file in this server's folder at `path`, folders and all, as the network drive would.
   * The file goes as it is, however large.
   */
  uploadToLibrary(file: File, path: string): Promise<void> {
    const encoded = path
      .split('/')
      .filter(Boolean)
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return this.admin('PUT', `/content/library/files/${encoded}`, file, UPDATE_TIMEOUT_MS);
  }

  /** Deletes the music itself from disk: a track by its path, an album or an artist by its id. */
  async deleteFromLibrary(kind: LibraryKind, item: LibraryEntry): Promise<void> {
    await this.admin('DELETE', `/content/library/${kind}`, kind === 'tracks' ? { audiopath: item.audiopath ?? item.id } : { id: item.id });
  }

  /** What is wrong on the server now: a share that cannot be reached, an account refused. */
  async conditions(): Promise<Condition[]> {
    const answer = await this.admin<{ conditions?: Condition[] }>('GET', '/conditions');
    return answer.conditions ?? [];
  }

  /** Mounts a share on the network into the library; the server tries it before it answers. */
  addShare(share: { name: string; server: string; folder: string; username?: string; password?: string; guest?: boolean }): Promise<void> {
    return this.admin('POST', '/content/library/storages', { ...share, type: 'cifs' }, TRYING_TIMEOUT_MS);
  }

  /** The server about itself: its version, how long it has run, its name and its pairing. */
  serverInfo(): Promise<ServerInfo> {
    return this.admin('GET', '/info');
  }

  /** How many warnings and errors the server kept since `sinceMs` ago. */
  /** The server's log as it stands, its last stretch; `missing` when it keeps none. */
  logText(): Promise<{ log?: string; missing?: boolean; limit?: number; detail?: LogDetail }> {
    return this.admin('GET', '/logs', undefined, TRYING_TIMEOUT_MS);
  }

  /** How much the log keeps while nobody reads along; more than `info` ends by itself after a day. */
  setLogDetail(level: LogDetail['level']): Promise<LogDetail> {
    return this.admin('PUT', '/logs/detail', { level });
  }

  /**
   * The log's new lines as they are written, one event each. The session cookie signs it in, as a
   * stream cannot carry a header of its own.
   */
  logStream(): EventSource {
    return new EventSource(`${this.origin}/admin/api/logs/stream`, { withCredentials: true });
  }

  async problemCount(sinceMs: number): Promise<number> {
    const answer = await this.admin<{ problems?: { count?: number }[] }>('GET', `/problems?sinceMs=${sinceMs}`);
    return (answer.problems ?? []).reduce((sum, problem) => sum + (problem.count ?? 1), 0);
  }

  /** The newest of every part, as the server last looked them up; `fresh` makes it look again now. */
  /** `ask`: whether the admin's password may be asked for it, see `askRights`. */
  async latestVersions(fresh = false, ask = false): Promise<{ latest: LatestVersions; checkedAt: string | null }> {
    const answer = await this.admin<{ latest?: Partial<LatestVersions>; checkedAt?: string }>(
      'GET',
      `/updates/check${fresh ? '?force=1' : ''}`,
      undefined,
      TRYING_TIMEOUT_MS,
      ask,
    );
    return { latest: { ...NO_LATEST, ...answer.latest }, checkedAt: answer.checkedAt ?? null };
  }

  /**
   * What was written with each release of a part, newest first. Between two cores of which one is a dev
   * build, what their commits say, as one release. A server from before this has no such route.
   */
  async releaseNotes(part: NotedPart, from: string | null, to: string): Promise<ReleaseNotes[]> {
    const query = new URLSearchParams({ part, ...(from ? { from } : {}), to });
    // Read along with the screen, so never a reason to ask for the password.
    return (await this.admin<{ releases: ReleaseNotes[] }>('GET', `/updates/notes?${query}`, undefined, TRYING_TIMEOUT_MS, false)).releases;
  }

  /** Every published version of the core, to install any of them. */
  coreVersions(): Promise<CoreVersions> {
    return this.admin('GET', '/server/versions', undefined, TRYING_TIMEOUT_MS);
  }

  /** Installs a version of the core, or the one offered when none is named. */
  updateCore(release?: string): Promise<CoreUpdate> {
    return this.admin('POST', '/server/update', release ? { release } : undefined, UPDATE_TIMEOUT_MS);
  }

  /** Puts a newer Sonn UI on the server, or the one named. */
  updateSonnUi(release?: string): Promise<{ updatedAt?: string }> {
    return this.admin('POST', '/sonnui/update', release ? { release } : undefined, UPDATE_TIMEOUT_MS);
  }

  /**
   * Installs these versions of the server's add-ons, together, for one restart. A server from before
   * `also` takes the first and leaves the rest ready.
   */
  updateComponents([first, ...also]: { name: string; version: string }[]): Promise<ComponentUpdate> {
    return this.admin('POST', '/components/update', { ...first, ...(also.length > 0 ? { also } : {}) }, UPDATE_TIMEOUT_MS);
  }

  /** The Sonn Client version the speakers take, each when it is not playing. */
  setSpeakersVersion(version: string): Promise<void> {
    return this.admin('POST', '/sonnclients/client-version', { version });
  }

  /** Who can sign in here. Passwords never come back. */
  async accounts(): Promise<Account[]> {
    const answer = await this.admin<{ users?: Account[] }>('GET', '/users');
    return answer.users ?? [];
  }

  /** Adds an account, or changes one: a password left out stays as it was. */
  saveAccount(account: { username: string; password?: string; admin?: boolean }): Promise<void> {
    return this.admin('POST', '/users', account);
  }

  removeAccount(username: string): Promise<void> {
    return this.admin('DELETE', `/users/${encodeURIComponent(username)}`);
  }

  // --- a room's setup --------------------------------------------------------

  /** The whole configuration as rooms are set up from it: the rooms, the power groups, Spotify. */
  /**
   * The Miniserver's link as the server sees it: its connection and since when, how many Loxone
   * apps are connected besides, and what became of the configuration it last pushed (undefined
   * from a server that does not keep that, null when nothing came since it started).
   */
  async loxoneLink(): Promise<LoxoneLink> {
    const [listeners, conditions] = await Promise.all([
      this.admin<{ loxone?: { kind?: string; address?: string; since?: number }[] }>('GET', '/listeners'),
      this.admin<{ miniserverConfig?: LoxoneLink['lastConfig'] }>('GET', '/conditions').catch(() => ({}) as { miniserverConfig?: undefined }),
    ]);
    const clients = listeners.loxone ?? [];
    const miniserver = clients.find((client) => client.kind === 'miniserver');
    return {
      miniserver: miniserver?.since ? { since: miniserver.since, ...(miniserver.address ? { address: miniserver.address } : {}) } : null,
      apps: clients.filter((client) => client.kind === 'app').length,
      lastConfig: conditions.miniserverConfig,
    };
  }

  async roomsConfig(): Promise<RoomsConfig> {
    const answer = await this.admin<{ config?: RoomsConfig }>('GET', '/config');
    return answer.config ?? {};
  }

  /**
   * Changes one room. What is given replaces what was there, part by part: the inputs as a whole,
   * the output as a whole (`output: null` takes it away), the power, the sound.
   */
  saveRoom(room: { id: number } & Partial<RoomConfig>): Promise<void> {
    return this.admin('POST', '/config/zones', { zones: [room] });
  }

  async addRoom(name: string): Promise<number | null> {
    const answer = await this.admin<{ zone?: { id?: number } } | undefined>('POST', '/config/zones/create', { name });
    return answer?.zone?.id ?? null;
  }

  removeRoom(id: number): Promise<void> {
    return this.admin('DELETE', `/config/zones/${id}`);
  }

  /**
   * The extensions added here, ahead of the Loxone project: all of them, as one list. The server
   * offers them to the Miniserver, which finds them as it finds a real one.
   */
  announceExtensions(serials: string[]): Promise<void> {
    return this.admin('POST', '/config/system', { audioserver: { announcedExtensions: serials } });
  }

  /** The shared power groups, all of them: they are saved as one list. */
  savePowerGroups(powerGroups: PowerGroup[]): Promise<void> {
    return this.admin('POST', '/config/groups', { powerGroups });
  }

  /** Who may keep a room's state: the server itself, or the system its speaker belongs to. */
  async stateControllers(): Promise<{ id: string; label: string; description?: string }[]> {
    const answer = await this.admin<{ stateControllers?: { id: string; label: string; description?: string }[] }>('GET', '/zones/state-controllers');
    return answer.stateControllers ?? [];
  }

  /** What went wrong in one room lately, newest first. */
  async roomProblems(zoneId: number, sinceMs: number): Promise<{ at: number; level: 'warn' | 'error'; message: string; count: number }[]> {
    const answer = await this.admin<{ problems?: { at: number; level: 'warn' | 'error'; message: string; count: number }[] }>('GET', `/problems?sinceMs=${sinceMs}&zone=${zoneId}`);
    return answer.problems ?? [];
  }

  /** Whether a speaker answers at its address; asked once, at rest. */
  async speakerAnswers(host: string, port?: number): Promise<boolean | null> {
    const answer = await this.admin<{ reachable?: boolean } | undefined>('POST', '/transports/ping', { host, ...(port ? { port } : {}) }).catch(() => null);
    return typeof answer?.reachable === 'boolean' ? answer.reachable : null;
  }

  /** Whether Spotify plays through Soloist here, which makes every room a Connect target. */
  async soloistInUse(): Promise<boolean> {
    const answer = await this.admin<{ hasApiKey?: boolean }>('GET', '/spotify/soloist/status').catch(() => null);
    return answer?.hasApiKey === true;
  }

  /** The Sonn Clients the server knows of, with what each says of itself. */
  async sonnClients(): Promise<SonnDevice[]> {
    const answer = await this.admin<{ devices?: SonnDevice[] }>('GET', '/sonnclients');
    return answer.devices ?? [];
  }

  /** Lets a Sonn Client go: refused (409) while a room still plays through it. */
  forgetSonnClient(deviceId: string): Promise<void> {
    return this.admin('DELETE', `/sonnclients/${encodeURIComponent(deviceId)}`);
  }

  /** The last log a Sonn Client sent; it sends one when told to with `send_logs`. */
  async sonnClientLog(deviceId: string): Promise<SonnLog> {
    const answer = await this.admin<Partial<SonnLog>>('GET', `/sonnclients/${encodeURIComponent(deviceId)}/logs`);
    return { lines: Array.isArray(answer.lines) ? answer.lines : [], receivedAt: typeof answer.receivedAt === 'string' ? answer.receivedAt : null };
  }

  saveSonnClient(deviceId: string, update: Partial<Pick<SonnDeviceConfig, 'zoneId' | 'players' | 'name' | 'sources'>>): Promise<SonnDevice> {
    return this.admin('PUT', `/sonnclients/${encodeURIComponent(deviceId)}`, update);
  }

  /** Takes a speaker that offered itself to more than one server. */
  claimSonnClient(deviceId: string): Promise<SonnDevice> {
    return this.admin('POST', `/sonnclients/${encodeURIComponent(deviceId)}/claim`);
  }

  /** Asks a Sonn Client to do something on the box: pair a phone or a remote, forget one. */
  sonnCommand(deviceId: string, command: string, args: string[] = []): Promise<void> {
    return this.admin('POST', `/sonnclients/${encodeURIComponent(deviceId)}/commands`, { command, args });
  }

  /** Every speaker on the network, each once, with every way to it. Null where the server cannot say. */
  async findSpeakers(): Promise<FoundSpeaker[] | null> {
    try {
      const answer = await this.admin<{ speakers?: FoundSpeaker[] }>('GET', '/transports/speakers', undefined, TRYING_TIMEOUT_MS);
      return (answer.speakers ?? []).filter((speaker) => speaker.ways?.length > 0);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 501)) return null;
      throw err;
    }
  }

  /** The kinds of output this server can play to, with the fields each is set up with. */
  async outputKinds(): Promise<OutputKind[]> {
    const answer = await this.admin<{ transports?: OutputKind[] }>('GET', '/transports');
    return answer.transports ?? [];
  }

  /**
   * One kind's own search, or with `host` the device at that address: what `ways` holds per protocol.
   * The path is the kind's (`airplay/devices`, `squeezelite/clients`, …); see `SEARCHES` in `setup`.
   */
  async searchKind(path: string, query = ''): Promise<Record<string, unknown>[]> {
    const answer = await this.admin<Record<string, unknown>>('GET', `/transports/${path}${query}`, undefined, TRYING_TIMEOUT_MS);
    const list = Object.values(answer).find(Array.isArray);
    return (list as Record<string, unknown>[] | undefined) ?? [];
  }

  /** What the keys of a room's remote can be given: favourites, inputs, stations. */
  remoteKeys(zoneId: number): Promise<RemoteKeyOptions> {
    return this.admin('GET', `/beoremote/zones/${zoneId}/keys`);
  }

  // --- transport -------------------------------------------------------------

  /**
   * Resumes what the zone already has queued, or **starts** `uri` when given one.
   *
   * `uri` is either a stream URL or a `source.id` this API handed out — resolving it and
   * rebuilding the queue is the server's job, which is what lets a client store an
   * opaque id and replay it later without knowing how content is modelled.
   */
  play(zoneId: number, uri?: string): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/play`, uri ? { uri } : undefined);
  }

  /** Keeps the zone's place; `play` resumes it. Live radio has none, so it reconnects. */
  pause(zoneId: number): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/pause`);
  }

  /** Gives the place up; `play` starts over. Both let power management switch an amp off. */
  stop(zoneId: number): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/stop`);
  }

  next(zoneId: number): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/next`);
  }

  previous(zoneId: number): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/previous`);
  }

  /** Moves the complete queue and current playback position to another zone. */
  handoff(sourceZoneId: number, targetZoneId: number): Promise<void> {
    return this.command('POST', `/zones/${sourceZoneId}/handoff`, { targetZoneId });
  }

  /** Absolute volume. A write above `volumeLimits.max` lands on the cap, not an error. */
  setVolume(zoneId: number, volume: number): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/volume`, { volume: Math.round(volume) });
  }

  /**
   * Relative volume — what a remote's up/down should send.
   *
   * Preferred over read-then-write: two clients stepping the same zone would otherwise
   * race, each basing its write on a value the other already changed.
   */
  nudgeVolume(zoneId: number, delta: number): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/volume`, { delta: Math.round(delta) });
  }

  /** Only meaningful when `source.seekable`; a live stream has no position to seek to. */
  seek(zoneId: number, position: number): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/position`, { position: Math.round(position) });
  }

  setPower(zoneId: number, power: 'on' | 'off'): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/power`, { power });
  }

  setRepeat(zoneId: number, repeat: ApiRepeatMode): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/repeat`, { repeat });
  }

  setShuffle(zoneId: number, shuffle: boolean): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/shuffle`, { shuffle });
  }

  /** Whether the room plays on with music that goes with its last track when its queue runs out. */
  setAutoplay(zoneId: number, autoplay: boolean): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/autoplay`, { autoplay });
  }

  /** Ten gains in dB, low band first, clamped server-side to -6..+6. */
  async setEqualizer(zoneId: number, bands: number[]): Promise<number[]> {
    const applied = await this.request<ApiZoneEqualizer>(
      'PUT',
      `/zones/${zoneId}/equalizer`,
      { bands },
    );
    return applied.bands;
  }

  /** Switches a zone to a configured input. There is no "leave" — you select something else. */
  selectInput(zoneId: number, inputId: string): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/input`, { input: inputId });
  }

  /** What is on the discs of the CD changer a zone listens to, as far as the server knows. */
  async getDiscs(zoneId: number): Promise<ApiDisc[]> {
    const { discs } = await this.request<{ discs: ApiDisc[] }>('GET', `/zones/${zoneId}/discs`);
    return discs;
  }

  /** The records the server knows of the turntable a zone listens to, the last one played first. */
  async getRecords(zoneId: number): Promise<ApiRecord[]> {
    const { records } = await this.request<{ records: ApiRecord[] }>('GET', `/zones/${zoneId}/records`);
    return records;
  }

  /** Says which edition a record is; null for the album as anyone knows it. */
  setRecordEdition(inputId: string, recordId: string, edition: string | null): Promise<void> {
    return this.command('PATCH', `/inputs/${encodeURIComponent(inputId)}/records/${encodeURIComponent(recordId)}`, { edition });
  }

  /** The story of a record; null when there is none, which is the ordinary answer, and from a server that has no such route. */
  recordAbout(inputId: string, recordId: string): Promise<ApiRecordAbout | null> {
    return this.request<ApiRecordAbout>('GET', `/inputs/${encodeURIComponent(inputId)}/records/${encodeURIComponent(recordId)}/about`).catch(() => null);
  }

  /** Sends the CD changer a zone listens to to another disc. Only with a `source.changer`. */
  playDisc(zoneId: number, disc: number): Promise<void> {
    return this.command('PUT', `/zones/${zoneId}/disc`, { disc });
  }

  // --- queue -----------------------------------------------------------------

  queueAppend(zoneId: number, uri: string): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/queue`, { uri });
  }

  queueNext(zoneId: number, uri: string): Promise<void> {
    return this.command('POST', `/zones/${zoneId}/queue`, { uri, next: true });
  }

  /** Jumps to an entry by its *entry* id (the same track twice has two ids). */
  queuePlay(zoneId: number, itemId: string): Promise<void> {
    return this.command('PATCH', `/zones/${zoneId}/queue`, { play: itemId });
  }

  /** Moves an entry before another; omit `beforeId` to send it to the end. */
  queueMove(zoneId: number, itemId: string, beforeId?: string): Promise<void> {
    return this.command('PATCH', `/zones/${zoneId}/queue`, {
      move: itemId,
      ...(beforeId ? { before: beforeId } : {}),
    });
  }

  queueRemove(zoneId: number, itemId: string): Promise<void> {
    return this.command('DELETE', `/zones/${zoneId}/queue`, { id: itemId });
  }

  /** `all: true` is required: wiping a queue should be asked for, not implied. */
  queueClear(zoneId: number): Promise<void> {
    return this.command('DELETE', `/zones/${zoneId}/queue`, { all: true });
  }

  queueUndo(zoneId: number): Promise<void> {
    return this.command('DELETE', `/zones/${zoneId}/queue`, { undo: true });
  }

  // --- favourites & recents --------------------------------------------------

  /** `name` is optional: without one the server names it from what it knows. */
  addFavorite(zoneId: number, uri: string, name?: string): Promise<ApiFavorite> {
    return this.request('POST', `/zones/${zoneId}/favorites`, {
      uri,
      ...(name ? { name } : {}),
    });
  }

  renameFavorite(zoneId: number, id: number, name: string): Promise<void> {
    return this.command('PATCH', `/zones/${zoneId}/favorites`, { id, name });
  }

  /** Reordering is simply the order you send. */
  reorderFavorites(zoneId: number, order: number[]): Promise<void> {
    return this.command('PATCH', `/zones/${zoneId}/favorites`, { order });
  }

  /** One favourite of a room in another as well, with the name and the sleeve it has. */
  copyFavorite(from: { zoneId: number; id: number }, zoneId: number): Promise<ApiFavorite> {
    return this.request('POST', `/zones/${zoneId}/favorites`, { from });
  }

  /** Whether the buttons that step through a room's favourites come past it. */
  setFavoriteInRound(zoneId: number, id: number, inRound: boolean): Promise<void> {
    return this.command('PATCH', `/zones/${zoneId}/favorites`, { id, inRound });
  }

  playFavorite(zoneId: number, id: number): Promise<void> {
    return this.command('PATCH', `/zones/${zoneId}/favorites`, { play: id });
  }

  removeFavorite(zoneId: number, id: number): Promise<void> {
    return this.command('DELETE', `/zones/${zoneId}/favorites`, { id });
  }

  clearRecents(zoneId: number): Promise<void> {
    return this.command('DELETE', `/zones/${zoneId}/recents`);
  }

  // --- grouping & alerts -----------------------------------------------------

  /**
   * Puts a room with the music another room plays: in that room's group, or in a new group with its
   * music when it plays alone. Without `room`, the music that last started.
   *
   * Returns the room's group as it now is. A 409 says why nothing moved (`nothing-playing`,
   * `fixed-group`, `speaker-group`, `leads-group`) as `ApiError.code`.
   */
  join(zoneId: number, room?: number): Promise<ApiGroupResult> {
    return this.request('POST', room === undefined ? `/zones/${zoneId}/join` : `/zones/${zoneId}/join/${room}`);
  }

  /** Takes a room out of its group; the others play on. */
  leave(zoneId: number): Promise<ApiGroupResult> {
    return this.request('POST', `/zones/${zoneId}/leave`);
  }

  /** These rooms together, as a scene sets them, with `origin`'s music when given. */
  makeGroup(members: number[], origin?: number): Promise<ApiGroupResult> {
    return this.request('POST', '/groups', origin === undefined ? { members } : { members, origin });
  }

  /** Dissolves a group: the music stays in its origin room, if that is still in it; the rest stop. */
  splitGroup(groupId: string): Promise<void> {
    return this.command('DELETE', `/groups/${encodeURIComponent(groupId)}`);
  }

  /** Moves every room of a group by the same amount, so the group's volume lands on `volume`. */
  setGroupVolume(groupId: string, volume: number): Promise<void> {
    return this.command('PUT', `/groups/${encodeURIComponent(groupId)}/volume`, { volume: Math.round(volume) });
  }

  // --- output timing ---------------------------------------------------------

  /**
   * Sets the delay a zone's speaker chain adds after its audio output, in ms.
   *
   * Raising it makes that room play **earlier**: the client subtracts it from every timestamp to
   * compensate for delay downstream of it (an amp, an active speaker). Use it on a room that arrives
   * late; there is no negative form.
   *
   * Persisted *and* applied live — Sendspin pushes it to the client without restarting the stream,
   * so the change is audible immediately and survives a reboot. `applied: false` means it was
   * stored but no live output took it (the protocol has no delay, or the named satellite is not
   * configured), which is a success: a device connecting later picks it up.
   *
   * `clientId` targets one satellite instead of the zone's own output.
   */
  setOutputDelay(
    zoneId: number,
    delayMs: number,
    clientId?: string,
  ): Promise<{ delayMs: number; applied: boolean; clientId: string | null }> {
    return this.request('PUT', `/zones/${zoneId}/output/delay`, {
      delayMs,
      ...(clientId ? { clientId } : {}),
    });
  }

  /** Plays a sound or spoken message over whatever the zone was doing, then hands it back. */
  alert(zoneId: number, request: ApiAlertRequest): Promise<unknown> {
    return this.request('POST', `/zones/${zoneId}/alert`, request);
  }

  /** Stops a looping alert (`alarm`, `fire`), which otherwise plays until told to stop. */
  stopAlert(zoneId: number, kind: ApiAlertRequest['kind']): Promise<unknown> {
    return this.request('DELETE', `/zones/${zoneId}/alert`, { kind });
  }

  // --- plumbing --------------------------------------------------------------

  /** A command whose success is `204 No Content` — the new state arrives over SSE. */
  private async command(method: string, path: string, body?: unknown): Promise<void> {
    await this.request<void>(method, path, body);
  }

  private request<T>(
    method: string,
    path: string,
    body?: unknown,
    /** Extra headers. Only `X-Sonn-Client-Id` so far, which makes a tab visible to itself. */
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    return this.send(`${this.base}${path}`, method, body, extraHeaders);
  }

  /** The admin API, under `/admin/api`; it answers errors in the same `{"error": …}` shape. */
  private async admin<T>(method: string, path: string, body?: unknown, timeoutMs = REQUEST_TIMEOUT_MS, ask = true): Promise<T> {
    const send = (): Promise<T> => this.send(`${this.origin}/admin/api${path}`, method, body, undefined, timeoutMs);
    try {
      return await send();
    } catch (err) {
      // What was asked waits for the password and then goes on, whatever it was. Not for what nobody pressed for (`ask`).
      if (ask && err instanceof ApiError && err.status === 401 && err.code === 'auth-required' && (await this.askRights?.())) return send();
      throw err;
    }
  }

  private async send<T>(url: string, method: string, body?: unknown, extraHeaders?: Record<string, string>, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        signal: controller.signal,
        headers: {
          // A file goes as it is; anything else as JSON.
          ...(body === undefined ? {} : { 'Content-Type': body instanceof Blob ? 'application/octet-stream' : 'application/json' }),
          ...extraHeaders,
        },
        ...(body === undefined ? {} : { body: body instanceof Blob ? body : JSON.stringify(body) }),
      });
    } catch (err) {
      // A dropped connection and an aborted timeout look the same to the UI: the
      // server is not answering. Distinguished from ApiError, which means it did.
      throw new ApiError(0, 'network-error', err instanceof Error ? err.message : undefined);
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      // The contract promises `{"error":"…"}` on 4xx, but a proxy or a crash can put
      // HTML here instead, so a failed parse must not mask the status code.
      let code = `http-${res.status}`;
      let message: string | undefined;
      let details: Record<string, unknown> = {};
      try {
        const payload = (await res.json()) as { error?: string; message?: string } & Record<string, unknown>;
        const { error, message: said, ...rest } = payload;
        code = error ?? code;
        message = said;
        details = rest;
      } catch {
        // Keep the status-derived code.
      }
      throw new ApiError(res.status, code, message, details);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }
}

/** The part of the stored configuration the player reads. */
export type ServerConfig = {
  system?: { audioserver?: { name?: string } };
  content?: {
    mediaServer?: { enabled?: boolean; friendlyName?: string };
    webdav?: { enabled?: boolean };
    spotify?: { clientId?: string | null; accounts?: { id?: string; user?: string; name?: string; displayName?: string; email?: string }[] };
    streamingServices?: StoredService[];
    radio?: { radioParadise?: { enabled?: boolean }; somaFm?: { enabled?: boolean } };
  };
};

/** What Tidal asks a stream in, best last. */
export type TidalQuality = 'LOW' | 'HIGH' | 'LOSSLESS' | 'HI_RES_LOSSLESS';

/** `available` is false as long as the server has no sonn-fairplay package, which it does not come with. */
export type LosslessStatus = { available: boolean; version: string | null; on: boolean; email: string | null; expired: boolean };

/** What a sign-in for lossless came to. */
export type LosslessStep =
  | { state: 'code'; loginId: string; digits: number; retry: boolean }
  | { state: 'done' }
  | { state: 'failed'; reason: 'refused' | 'code' | 'later' | 'gone' | 'unavailable' | 'failed' };

/**
 * A service's account as the server keeps it, secrets and all: it is sent back whole on a change
 * (`saveService`). The fields named are the ones the panels read.
 */
export type StoredService = Record<string, unknown> & {
  id: string;
  label: string;
  provider: string;
  host?: string;
  port?: number;
  apiKey?: string;
  mode?: 'source' | 'sink';
  userToken?: string;
  ytmusicCookie?: string;
  ytmusicPoTokenUrl?: string;
  youtubeApiKey?: string;
  deezerArl?: string;
  soundcloudOauthToken?: string;
  subsonicUrl?: string;
  subsonicUsername?: string;
  jellyfinUrl?: string;
  jellyfinUsername?: string;
  jellyfinToken?: string;
  tidalQuality?: TidalQuality;
  tidalClientId?: string;
  tidalClientSecret?: string;
  tidalAccessToken?: string;
  tidal?: { userName?: string; countryCode?: string; refreshError?: string; deliveredQuality?: TidalQuality };
  amazonMusic?: { country?: string; accountName?: string; tier?: 'unlimited' | 'prime' | 'free' };
};

type WayStatus = { enabled: boolean; url: string };

/** One account as Soloist knows it: whether it is signed in to play, and a sign-in under way. */
export type SoloistAccount = {
  id: string;
  label: string;
  paired: boolean;
  pairing?: { state: 'idle' | 'pairing' | 'paired' | 'failed'; deviceName?: string; error?: string; username?: string };
};

/** One Soloist version kept on the server. */
export type SoloistBuild = {
  version: string;
  expiresInDays: number | null;
  playedAt: number | null;
  active: boolean;
};

/** The admin API's `/spotify/soloist/status`. */
export type SoloistStatus = {
  hasApiKey: boolean;
  lossless: boolean;
  /** Absent from a core that cannot leave Spotify playing elsewhere alone. */
  takeOver?: boolean;
  hostArch: string;
  expiry: { daysAtCheck: number } | null;
  /** Whether Spotify publishes a build for this machine, which the server then fetches itself. */
  autoUpdates: boolean;
  build: { checkedAt?: number } | null;
  binary: { present: boolean; executable: boolean; version?: string; expiresInDays?: number };
  autoUpdate?: boolean;
  builds?: SoloistBuild[];
  newerAvailable?: string | null;
  accounts: SoloistAccount[];
};

/** The admin API's `/info`, as far as the player reads it. */
export type ServerInfo = {
  version?: string;
  buildChannel?: string;
  uptime?: number;
  name?: string;
  paired?: boolean;
  loxoneEnabled?: boolean;
  miniserverIp?: string;
  miniserverSerial?: string;
  /** The AudioServer's own serial, the identity Loxone pairs with. */
  serial?: string;
  zones?: number;
  host?: { hostname?: string; platform?: string; arch?: string; release?: string; node?: string };
  /** Runs in a container. */
  containerized?: boolean;
  /** The branch of the working copy it runs from; null in a container. */
  gitBranch?: string | null;
  apiVersion?: string;
  /** Something brings the server back when it stops, so it restarts itself after an update. */
  restartSupervised?: boolean;
  /** A version an update installed that did not start, so the server went back. */
  coreUpdateFailed?: string | null;
  packages?: Record<string, { installed: string | null; declared: string | null }>;
  sonnUi?: WebBundle;
  adminUi?: WebBundle;
  /** The bundle versions this core wants, when it wants any. */
  requires?: { adminUi: string | null; sonnUi: string | null };
  sonnClient?: { installed: string | null };
};

/** A web app the server serves: what is on disk, and the core it was built for. */
export type WebBundle = { installed?: string | null; satisfied?: boolean; minCore?: string | null };

/** The newest of every part, as the server's release feed has them. */
export type LatestVersions = {
  core: string | null;
  corePrerelease: string | null;
  ui: string | null;
  uiPrerelease: string | null;
  uiMinCore: string | null;
  uiPrereleaseMinCore: string | null;
  sonnUi: string | null;
  sonnUiPrerelease: string | null;
  sonnUiMinCore: string | null;
  sonnUiPrereleaseMinCore: string | null;
  sonnClient: string | null;
  components: Record<string, string>;
  /** The core version an update installs on this server, on the channel it follows. */
  coreOffered: string | null;
  coreChannel: string | null;
};

/** The parts that are released with notes. */
export type NotedPart = 'core' | 'sonnUi' | 'speakers' | `component:${string}`;

/** One release and what was written with it, as markdown. */
export type ReleaseNotes = { version: string; prerelease: boolean; publishedAt: string | null; url: string | null; notes: string };

const NO_LATEST: LatestVersions = {
  core: null,
  corePrerelease: null,
  ui: null,
  uiPrerelease: null,
  uiMinCore: null,
  uiPrereleaseMinCore: null,
  sonnUi: null,
  sonnUiPrerelease: null,
  sonnUiMinCore: null,
  sonnUiPrereleaseMinCore: null,
  sonnClient: null,
  components: {},
  coreOffered: null,
  coreChannel: null,
};

export type CoreChannel = 'dev' | 'testing' | 'beta' | 'stable';

export type CoreVersions = {
  running: string;
  /** The version it was installed as, which an update leaves in place. */
  base: string | null;
  channel: string;
  tags?: { latest?: string; beta?: string; dev?: string };
  versions: { version: string; channel: CoreChannel; publishedAt: string | null }[];
};

export type CoreUpdate = { release?: string; willRestart?: boolean; restartRequired?: boolean; updatedAt?: string };

export type ComponentUpdate = { installed: string | null; willRestart?: boolean; restartRequired?: boolean };

/**
 * A room as it is set up: the admin API's `zones[]`, as far as the room's setup reads it. Optional
 * parts take `undefined` as well, because a change sends what it leaves out as such and JSON drops it.
 */
export type RoomConfig = {
  id: number;
  name: string;
  output?: RoomOutput | null | undefined;
  /** The output as older configurations kept it: a list of one. */
  transports?: RoomOutput[] | undefined;
  inputs?: RoomInputs | undefined;
  playback?: { resetVolumeOnPause?: boolean | undefined; autoplay?: boolean | undefined } | null | undefined;
  equalizer?: { provider?: 'off' | 'builtin' | 'squeezelite-mr' | undefined; callbackUrl?: string | undefined; bands?: number[] | undefined; loudness?: boolean | undefined } | null | undefined;
  powerManager?: PowerManager | null | undefined;
  state?: { controller?: string | undefined; [key: string]: unknown } | undefined;
  volumes?: Partial<Record<'default' | 'alarm' | 'fire' | 'bell' | 'buzzer' | 'tts' | 'volstep' | 'maxVolume', number>> | undefined;
  /** The serial of the AudioServer or extension the Miniserver put this room on. */
  sourceSerial?: string | undefined;
  /** The Home Assistant area this room is. */
  homeAssistantArea?: string | undefined;
};

/** What a room plays through: the kind, and that kind's own fields. */
export type RoomOutput = { id: string; [key: string]: unknown };

export type RoomInputs = {
  airplay?: { enabled: boolean; [key: string]: unknown } | null | undefined;
  spotify?: { enabled: boolean; [key: string]: unknown } | null | undefined;
  dlna?: { enabled: boolean; publishName?: string | undefined } | null | undefined;
  /** B&O products can take the room along, and the B&O app can add it. */
  beolink?: { enabled: boolean; sourceManager?: boolean | undefined } | null | undefined;
  bluetooth?: RoomBluetooth | null | undefined;
  beoremote?: RoomRemote | null | undefined;
  [key: string]: unknown;
};

export type RoomBluetooth = {
  enabled: boolean;
  deviceId?: string | undefined;
  publishName?: string | undefined;
  discoverableSeconds?: number | undefined;
  pin?: string | undefined;
  control?: boolean | undefined;
};

export type RemoteKey = { kind: 'none' } | { kind: 'favorite'; slot: number } | { kind: 'lineIn'; inputId: string } | { kind: 'radio'; audiopath: string; name?: string | undefined };

export type RoomRemote = {
  enabled: boolean;
  models?: { one?: boolean | undefined; essence?: boolean | undefined } | undefined;
  deviceId?: string | undefined;
  submenuSource?: 'radio' | 'favorites' | null | undefined;
  includeLineIns?: boolean | undefined;
  keys?: Record<string, RemoteKey> | null | undefined;
};

export type RemoteKeyOptions = {
  buttons: { button: string; code: string; defaultSlot: number }[];
  bindings: Record<string, RemoteKey>;
  favorites: { slot: number; name: string }[];
  lineIns: { id: string; name: string }[];
  radios: { audiopath: string; name: string }[];
};

/** How a room's (or a power group's) amplifier is switched. */
export type PowerManager = {
  powerGroupId?: string | undefined;
  activeModes?: ('play' | 'pause')[] | undefined;
  playbackPreDelayMs?: number | undefined;
  offDelayEnabled?: boolean | undefined;
  offDelayMs?: number | undefined;
  gpio?: { enabled?: boolean | undefined; pin?: number | undefined; activeHigh?: boolean | undefined; driver?: 'gpioset' | undefined; chip?: string | undefined } | null | undefined;
  url?: {
    enabled?: boolean | undefined;
    onUrl?: string | undefined;
    onMethod?: string | undefined;
    onBody?: unknown;
    offUrl?: string | undefined;
    offMethod?: string | undefined;
    offBody?: unknown;
  } | null | undefined;
  udp?: { enabled?: boolean | undefined; host?: string | undefined; port?: number | undefined; onPayload?: string | undefined; offPayload?: string | undefined } | null | undefined;
  crelay?: { enabled?: boolean | undefined; serial?: string | undefined; relay?: string | undefined } | null | undefined;
};

/** The voice announcements and alarms are spoken in. */
export type VoiceConfig = {
  provider?:
    | { type: 'internal' }
    | { type: 'loxberry-tts'; enabled?: boolean; host?: string; mqttPort?: number; protocol?: 'mqtt' | 'mqtts'; username?: string; password?: string }
    | {
        type: 'openai-tts';
        enabled?: boolean;
        baseUrl?: string;
        apiKey?: string;
        model?: string;
        voice?: string;
        format?: VoiceFormat;
        instructions?: string;
        /** A voice per language code: the speech server is never told the language, the voice carries it. */
        voiceByLanguage?: Record<string, string>;
      };
  /** When the chosen voice fails, the built-in one speaks instead. */
  fallbackToInternal?: boolean;
};

export type VoiceFormat = 'mp3' | 'opus' | 'aac' | 'flac' | 'wav';

/** One alert sound the server came with; `hasBackup` once it was replaced. */
export type AlertSound = { id: string; filename: string; url: string; hasBackup?: boolean };

export type PowerGroup = { id: string; name?: string | undefined; powerManager?: PowerManager | null | undefined };

/** How the integration with Home Assistant stands. */
/** How far the rooms are from being media players in Home Assistant; `step` is null while it is not connected. */
export type HomeAssistantPlayers = { step: 'by-hand' | 'prepare' | 'install' | 'restart' | 'restarting' | 'add' | 'added' | null; working: boolean };

export type HomeAssistantStatus = {
  enabled: boolean;
  /** Its areas are the rooms; otherwise the rooms are only players there. */
  suppliesRooms: boolean;
  url: string | null;
  name: string | null;
  connected: boolean;
  problem: 'unreachable' | 'refused' | 'signed-out' | null;
  /** The ones on the network. */
  found: { name: string; url: string }[];
  /** Its areas, each with the room it is here. */
  areas: { id: string; name: string; zoneId: number | null }[];
  /** Rooms that are no area of it, by id: only these are removed here. */
  elsewhere: number[];
};

export type RoomsConfig = {
  /** The line-ins: a turntable or a CD player, recorded and offered as a source. */
  inputs?: { lineIn?: { inputs?: LineIn[] } };
  /**
   * What the Miniserver last pushed: its checksum is how it knows it is unchanged, `changedAt` when
   * one with another checksum came in.
   */
  rawAudioConfig?: { crc32?: string; changedAt?: string };
  system?: {
    miniserver?: { ip?: string; serial?: string };
    homeAssistant?: { enabled?: boolean; url?: string; name?: string; playersOnly?: boolean };
    audioserver?: {
      loxoneEnabled?: boolean;
      paired?: boolean;
      managedPlayers?: boolean;
      /** Its address on the network. */
      ip?: string;
      /** Seconds one track fades into the next, for every room; 0 or none is no fade. */
      crossfadeSec?: number;
      /** One track follows the next without a gap; on unless switched off. */
      gapless?: boolean;
      /** The AudioServer's own serial; an extension's is this one counted up by its place. */
      macId?: string;
      /** The extensions the Loxone project has. */
      extensions?: { mac?: string; name?: string }[];
      /** Serials of extensions added here that the Loxone project does not have yet. */
      announcedExtensions?: string[];
    };
  };
  content?: { spotify?: { accounts?: unknown[] }; tts?: VoiceConfig; radio?: RadioConfig };
  groups?: { powerGroups?: PowerGroup[] };
  zones?: RoomConfig[];
};

/** See `ApiClient.loxoneLink`. */
export type LoxoneLink = {
  miniserver: { since: number; address?: string } | null;
  apps: number;
  lastConfig: { at: number; outcome: 'applied' | 'unchanged' | 'rejected' } | null | undefined;
};

export type SonnCard = { id: string; name?: string; is_default?: boolean; channels?: number; sample_rates?: number[] };

export type SonnPlayer = {
  clientId: string;
  name?: string | undefined;
  output?: string | undefined;
  /** Its channels on a card it shares, counted from one: left and right, or one for both. */
  outputChannels?: number[] | undefined;
  /** The rate of a card it shares, the same for every speaker there. */
  sampleRate?: number | undefined;
  enabled?: boolean | undefined;
  volumeHook?: string | undefined;
  volumeControl?: 'auto' | 'software' | 'alsa' | 'hook' | undefined;
  mixerMapped?: boolean | undefined;
  [key: string]: unknown;
};

export type SonnDeviceConfig = {
  deviceId: string;
  name?: string;
  zoneId?: number | null;
  players?: SonnPlayer[];
  /** Its inputs, each a line-in it can feed. */
  sources?: SonnSource[];
  hostname?: string;
  model?: string;
  version?: string;
  lastSeen?: string;
};

/** A Sonn Client: its settings here, what it registered as, and what it last said of itself. */
export type SonnDevice = {
  deviceId: string;
  online: boolean;
  claimed?: boolean;
  config: SonnDeviceConfig | null;
  registration: {
    hostname?: string;
    model?: string;
    version?: string;
    ip?: string;
    mac?: string;
    os?: string;
    arch?: string;
    outputs: SonnCard[];
    inputs: SonnCard[];
    capabilities?: { features?: string[] };
    components?: SonnComponent[];
  } | null;
  /** When it last said how it is; null when it never did. */
  statusReceivedAt?: string | null;
  status: {
    version?: string;
    uptime_s?: number;
    components?: SonnComponent[];
    pairing?: { state?: string; address?: string; name?: string; message?: string };
    bluetooth?: {
      enabled?: boolean;
      discoverable?: boolean;
      name?: string;
      devices?: { address: string; name: string; connected?: boolean; streaming?: boolean }[];
      now_playing?: { title?: string; artist?: string; album?: string; status?: string } | null;
      last_error?: string | null;
    };
    beoremote?: { devices?: { address: string; name: string; connected?: boolean; kind?: 'one' | 'essence' }[]; last_error?: string };
  } | null;
};

/** yt-dlp, which unlocks every YouTube track: the version there is and the newest. */
export type YtDlpStatus = { version: string | null; latest: string | null; updateAvailable: boolean | null; managed?: boolean };

/** YouTube Music's sign-ins and its PO Token plumbing. */
export type YtMusicStatus = {
  potPlugin: { installed: string | null; latest: string | null; updateAvailable: boolean | null };
  bridges: Array<{
    id: string;
    label: string;
    hasCookie: boolean;
    cookie: { state: 'ok' | 'expired' | 'invalid' | 'missing' | 'unknown'; checkedAt: number | null; message: string | null };
    potTokenUrl: string | null;
    potServer: { ok: boolean; version: string | null; error: string | null } | null;
  }>;
};

/** The radio that comes with the server: Radio Paradise, SomaFM. */
export type RadioConfig = { radioParadise?: { enabled?: boolean }; somaFm?: { enabled?: boolean }; songCovers?: { enabled?: boolean } };

/** A line-in, as it is kept: what it is called and looks like, and where its sound comes from. */
export type LineIn = {
  id: string;
  name: string;
  /** Its picture in the Loxone app: 0 line in, 1 CD player, 2 computer, 3 iMac, 4 iPod, 5 phone, 6 radio, 7 screen, 8 turntable. */
  /** What is connected to it; a server from before it was asked gives none. */
  type?: ApiInputType | undefined;
  iconType?: number | undefined;
  /** Whether what plays is recognized, for its title and artist. */
  metadataEnabled?: boolean | undefined;
  /** Gear that takes commands: started when picked, stopped when the room moves on. */
  controllable?: boolean | undefined;
  /** Gear that takes commands and has six discs to choose from. */
  discs?: boolean | undefined;
  /** The room it starts in by itself when sound comes in. */
  autoPlayZoneId?: number | undefined;
  source: {
    type?: 'sendspin' | 'dlna' | 'beolink' | 'ingest' | undefined;
    clientId?: string | undefined;
    publishName?: string | undefined;
    vad_threshold_db?: number | undefined;
    vad_hold_ms?: number | undefined;
    /** Of a Bang & Olufsen product: which one, and which of its sources. */
    jid?: string | undefined;
    product?: string | undefined;
    source?: string | undefined;
    sourceName?: string | undefined;
    sourceType?: string | undefined;
  } & Record<string, unknown>;
};

/** A source of a Bang & Olufsen product that can be a line-in. */
export type BeolinkSource = { jid: string; product: string; source: string; name: string; type: string };

/** A Sendspin client that records: a Sonn Client's input, or another source. */
export type SendspinSource = { id: string; clientId: string; name?: string; remote?: string; sourceSignal?: string | null };

/** An input on a Sonn Client: the sound card it records from, and the script that works the gear. */
export type SonnSource = { clientId: string; input?: string | undefined; enabled?: boolean | undefined; controls?: string[] | undefined; controlHook?: string | undefined } & Record<string, unknown>;

/** The library as the server reads it; `status` 1 while it is reading. */
export type LibraryStatus = { status: number; lastScanAt?: number | null; trackCount?: number | null; albumCount?: number | null; artistCount?: number | null };

/** A share on the network in the library. */
export type LibraryShare = { id: string; name: string; server: string; folder: string; type: string; username?: string; guest?: boolean; options?: string };

/** MQTT as the server keeps it, and how it is doing: the password itself never comes back. */
export type MqttStatus = {
  enabled: boolean;
  host: string;
  port: number | null;
  protocol: 'mqtt' | 'mqtts';
  username: string;
  hasPassword: boolean;
  topicPrefix: string;
  publishProgress: boolean;
  connected: boolean;
  lastError: string | null;
  /** Messages published since it connected: a sign of life. */
  published: number;
};

export type LibraryKind = 'albums' | 'artists' | 'tracks';

/** One row of a library page: an album or artist with its count, or a track with its path. */
export type LibraryEntry = { id: string; name: string; coverurl?: string; items?: number; audiopath?: string; artist?: string; album?: string; duration?: number };

/** How much the server's log keeps, and when (ms) it goes back to `info`. */
export type LogDetail = { level: 'info' | 'debug' | 'spam'; until: number | null };

export type LibraryPage = { items: LibraryEntry[]; offset: number; limit: number; total: number; truncated: boolean };

/** Something wrong on the server now, of a kind (`share`, `account`, …), with what it is about. */
export type Condition = { kind: string; id: string; detail?: string };

/** A piece of software on a Sonn Client, as it reports it. */
export type SonnComponent = { name?: string; version?: string | null; state?: string };

/** The last log a Sonn Client handed over; `receivedAt` is null before it ever sent one. */
export type SonnLog = { lines: string[]; receivedAt: string | null };

/** One speaker on the network, each once, with every way to play to it. */
export type FoundSpeaker = {
  address: string;
  name: string;
  model: string;
  ways: { protocol: 'sendspin' | 'sonos' | 'bluos' | 'squeezelite' | 'snapcast' | 'airplay' | 'googleCast' | 'dlna' | 'beolink'; device: Record<string, unknown> }[];
  suggested: string;
};

/** A kind of output, with the fields it is set up with. */
export type OutputKind = {
  id: string;
  label: string;
  fields: { id: string; label?: string; required?: boolean; type?: string; options?: { value: string; label: string }[]; placeholder?: string; description?: string }[];
};

/** An account that can sign in. */
export type Account = { username: string; admin: boolean; source: 'local' | 'loxone' };

/** Each way in; null when the server does not have it. */
export type AccessWays = {
  dlna: { on: boolean; name: string | null };
  subsonic: { on: boolean; url: string } | null;
  jellyfin: { on: boolean; url: string } | null;
  webdav: { on: boolean; url: string };
};

/** Whether the areas of Home Assistant are the rooms. */
export function homeSupplies(config: RoomsConfig | null): boolean {
  const system = config?.system;
  return system?.audioserver?.loxoneEnabled !== true && system?.homeAssistant?.enabled === true && system.homeAssistant.playersOnly !== true;
}
