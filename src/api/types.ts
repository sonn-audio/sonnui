/**
 * The `/api/v1` wire contract, as this client consumes it.
 *
 * A hand-kept mirror of the server's own `ApiZoneState` and friends. It is
 * duplicated rather than imported because the point of this player is to prove the
 * published contract is sufficient on its own: if a field only makes sense with the
 * server's source tree open next to you, that is a finding, not something to paper
 * over with a shared import.
 *
 * Two rules from the contract shape everything below:
 *
 *  - **Additive only.** New fields and new `kind`/`icon`/event `type` values are not
 *    breaking, so every union here is treated as open — see `ApiSourceKind`. A value we
 *    have never heard of must render as "something", never throw.
 *  - **`null` means absent.** The server uses `null` instead of empty-string sentinels,
 *    so `if (zone.track)` is the whole idle check.
 */

/** Playback state. */
export type ApiPlaybackState = 'playing' | 'paused' | 'stopped';

/** Repeat strategy. */
export type ApiRepeatMode = 'off' | 'one' | 'all';

/**
 * Where the audio comes from.
 *
 * `(string & {})` keeps the known values autocompleting while still accepting one the
 * server added after this file was written — the contract explicitly reserves the right
 * to add kinds, and `unknown` is its placeholder for clients that must not fail on them.
 */
export type ApiSourceKind =
  | 'track'
  | 'radio'
  | 'playlist'
  | 'linein'
  | 'airplay'
  | 'spotify'
  | 'bluetooth'
  /** The speaker plays something of its own; see `ApiSource.system`. */
  | 'external'
  | 'unknown'
  // eslint-disable-next-line @typescript-eslint/ban-types
  | (string & {});

/** What is currently playing. `null` on the zone when nothing is loaded. */
export interface ApiTrack {
  title: string;
  artist: string;
  album: string;
  /** Absolute URL, or empty string when there is no artwork. */
  coverUrl: string;
  animatedCoverUrl?: string;
  colors: {
    primary: [number, number, number];
    accent: [number, number, number];
    backgroundDark: [number, number, number];
    backgroundLight: [number, number, number];
    onDark: [number, number, number];
    onLight: [number, number, number];
  } | null;
}

/** Which source the current audio came from. */
export interface ApiSource {
  kind: ApiSourceKind;
  /**
   * Whether `PUT /zones/{id}/position` does anything. False for a live stream.
   * Read this rather than inferring it from `duration === 0`.
   */
  seekable: boolean;
  /** Human-readable label: station name, service name, input name. */
  name: string;
  /**
   * With `kind: 'external'`: the speaker system that reports it (`beolink`, `sonos`, `bluos`,
   * `musicassistant`; an open set). No stream of the server's runs to the room.
   */
  system?: string;
  /**
   * Opaque provider-native id. Safe to store and hand back to `play`; never parse it.
   * Absent on sources that cannot be restarted by id.
   */
  id?: string;
  /** Only on a line-in that is a CD changer: where the machine is. */
  changer?: ApiChanger;
  /** Only on radio: the station itself, whose logo gives way to the cover of a song. */
  station?: { name: string; logoUrl: string | null };
  /** Only on a line-in that is a turntable: the record on it, both null while that is not known. */
  record?: { id: string | null; track: number | null; speed?: ApiPlatterSpeed | null; side?: ApiRecordSide | null };
}

/** The side of a record that is up. */
export interface ApiRecordSide {
  /** Its letter, on over the records of a set. */
  name: string;
  /** Which record of the set, from 1; null for a single one. */
  disc: number | null;
  /** Its last song plays. */
  last: boolean;
  /** When it is over, in Unix milliseconds and good for minutes; null while that is not known. */
  ends: number | null;
}

/** How fast a platter turns, heard from the record on it over the last minute. */
export interface ApiPlatterSpeed {
  rpm: number;
  /** The speed it is meant to have. */
  nominal: 33.33 | 45 | 78;
  /** How far it is off that, in percent; above zero is too fast. */
  deviation: number;
}

/** A `disc` without a `track` is the machine on its way to it; both null, it has not told yet. */
export interface ApiChanger {
  discs: number;
  disc: number | null;
  track: number | null;
}

/** A record that was played on a turntable. */
export interface ApiRecord {
  id: string;
  album: string;
  /** Empty when none has more than half of its songs. */
  artist: string;
  coverUrl: string | null;
  /** The same album at Apple Music; absent without that service. */
  itemId?: string;
  /** Which edition of the album it is, when somebody said so: a mix or a pressing that cannot be recognized. */
  edition?: string;
  /** How often it was put on and when it was last heard, in Unix milliseconds; absent when that is not known. */
  played?: { times: number; last: number };
  /** How far its quiet and its loud passages are apart, in LU; absent until enough of it was heard. */
  loudnessRange?: number;
  /** Its hard clicks, for a record on a turntable; absent until enough of it was heard, and from an older server. */
  clicks?: { perMinute: number; /** Far more than most on this player. */ standsOut: boolean; change?: { to: 'fewer' | 'more'; since: number } };
  /**
   * In order. `duration` in seconds, 0 when it is not known. Of a record of which a pressing is known every song has
   * the letter of its `side`, on over the records of a set, and its `place` there. `clicks` are the seconds into the
   * song where it clicked the last time.
   */
  tracks: Array<ApiDisc['tracks'][number] & { side?: string; place?: number; clicks?: number[] }>;
}

/** The story of a record, or of who it is by when nobody wrote about the album. */
export interface ApiRecordAbout {
  /** Paragraphs apart by blank lines. */
  description: string;
  /** To be shown with it: the licence asks for it. */
  source: { name: string; url: string | null } | null;
  year?: number;
  of: 'album' | 'artist';
}

/** What one disc of a changer seems to be, from what was heard of it. */
export interface ApiDisc {
  disc: number;
  album: string;
  /** Empty when its songs are by different artists. */
  artist: string;
  coverUrl: string | null;
  /** In order, and empty until the album is certain. `duration` in seconds, 0 when it is not known. */
  tracks: Array<{ track: number; title: string; artist: string; duration: number }>;
}

/** What a zone's volume will actually accept. */
export interface ApiVolumeLimits {
  /** Highest volume this zone will go to. Render sliders against this, not 100. */
  max: number;
  /** Level the zone returns to when it powers on. */
  default: number;
  /** How far one remote-style step should move. */
  step: number;
}

/**
 * Where a group comes from, and so what can change it: `sonn` made here, `fixed` a Loxone fixed group
 * (only Loxone Config changes its own rooms), `speaker` made in a speaker's own app (shown, not changed).
 */
export type ApiGroupKind = 'sonn' | 'fixed' | 'speaker';

/**
 * Rooms playing as one. A group is the music: no room leads it, and transport on any of its rooms acts
 * on all of them. `null` on a zone that plays alone.
 */
export interface ApiGroup {
  /** Its own, kept while rooms come and go. */
  id: string;
  kind: ApiGroupKind;
  /** Zone ids, ascending. */
  members: number[];
  /** The room the music came from. Information, not a leader; it may have left. */
  origin: number;
  /** The group's volume, the average of its rooms. */
  volume: number;
}

/** How a zone reaches its speakers. */
export interface ApiOutput {
  /** e.g. `sendspin`, `snapcast`, `googlecast`, `dlna`, `sonos`, `airplay`. Open set. */
  protocol: string;
  name?: string;
  /**
   * The specific device, when the protocol identifies one. Reported whether or not the
   * zone is playing and whether or not the device is reachable, so `connected` is the
   * live link state while `id` stays put.
   */
  device?: {
    id: string | null;
    name: string | null;
    connected: boolean;
  };
  capabilities?: ApiOutputCapabilities | null;
  /**
   * How this zone's audio is timed against the device, for protocols with a clock agreement.
   *
   * Null or absent means the protocol cannot say — **not** that it is out of sync. An output that
   * hands bytes to a renderer has no shared clock to report on.
   */
  sync?: ApiOutputSync | null;
}

/**
 * The timing relationship with the device.
 *
 * `state` and `delayMs` are the agreement — the device says whether it locked onto the shared
 * clock, and `delayMs` is the offset deliberately dialled in for it (settable via
 * `PUT /zones/{id}/output/delay`). The rest measures how well the server holds its end up, and is
 * null while nothing streams because it describes a stream in flight.
 *
 * Read `leadMs` against the **band** `[targetLeadMs, targetLeadMs + leadMarginMs]`. The sender fills
 * the band and then waits, so per-frame leads sweep all of it and a lead near the top is healthy —
 * comparing against the target alone makes a by-design 100 ms look like trouble. What says it is
 * *healthy* is `leadMinMs`, the floor: while it holds at or above the target the player never runs
 * out of audio. A `driftMs` that keeps growing is a slipping timeline.
 */
export interface ApiOutputSync {
  state: 'synchronized' | 'error' | 'external_source' | 'unknown';
  /**
   * Delay this device's chain adds *after* its audio output — an amp, an active speaker.
   * Raising it makes the room play **earlier**, because the client subtracts it from each timestamp.
   *
   * What the server asked for. `deviceDelayMs` is what the device last said it has.
   */
  delayMs: number;
  /**
   * The delay the device last declared, or null if it never has.
   *
   * Not a confirmation signal, and not worth showing as one: the device applies the command straight
   * away — that is how the protocol works — and simply does not mention the value until the next
   * state message it sends for some other reason. So this trails `delayMs` after every write, and a
   * display built on the difference tells you only that you just changed something.
   *
   * It is here because it is a different fact: a device configured elsewhere can hold a value nobody
   * asked it for (an installer's offset for the amplifier it is wired to). Whether a device accepts
   * the command at all is a separate question, answered by its advertised `supported_commands` rather
   * than by watching this number.
   */
  deviceDelayMs: number | null;
  /** The bottom of the band frames are scheduled in. */
  targetLeadMs: number;
  /** How far above it the sender may run before it backpressures. */
  leadMarginMs: number;
  leadMs: number | null;
  /** The lowest lead in the last couple of seconds. Healthy while it holds at or above the target. */
  leadMinMs: number | null;
  driftMs: number | null;
}

/**
 * What the device on the other end can do.
 *
 * Named rather than inline because a consumer needs to accept it on its own: the analysis display
 * takes `visualizer` to decide what to ask the stream for, instead of hardcoding a rate the device
 * may not support.
 */
export interface ApiOutputCapabilities {
  formats: Array<{ codec: string; sampleRate: number; bitDepth: number; channels: number }>;
  roles: string[];
  visualizer: {
    types: string[];
    /** Samples per second the device can sustain. A ceiling, not a suggestion. */
    rateMax: number;
    spectrum: { bins: number; scale: string; fMin: number; fMax: number } | null;
  } | null;
}

/**
 * What a zone is streaming right now.
 *
 * The audio **as it leaves the server**, not the file's own format: a zone whose output cannot
 * take 192 kHz gets it resampled, and this reports what the device actually receives. So two
 * zones playing the same track legitimately disagree — here a squeezelite zone gets
 * `flac/44100/16` while a sendspin one gets `pcm/48000/24`.
 */
export interface ApiStreamFormat {
  /** `pcm`, `flac`, `mp3` — the encoding on the wire to the device. */
  codec: string;
  /** Hz, e.g. 44100 or 192000. */
  sampleRate: number;
  /** Bits per sample, e.g. 16 or 24. */
  bitDepth: number;
  channels: number;
  /**
   * Bits per second, or null when there is nothing to report yet.
   *
   * Observed to be a **live measurement rather than a property**: it is null on the first
   * event of a stream and then moves every second as the encoder's output varies. Treat it as
   * a reading, not a spec — which is why the UI rounds it to kbps and does not animate it.
   */
  bitrate: number | null;
  highRes: boolean;
}

/**
 * Every way the server can alter the audio, named.
 *
 * `dspApplied` says *whether* something happened; this says what. Added to the contract for this
 * player: a chain that might have resampled, requantised, gained, delayed, equalised or re-encoded
 * reported as one boolean is exactly the vagueness a technical readout exists to remove.
 *
 * Produced server-side by the object that builds the ffmpeg command line, from the same inputs — so a
 * stage cannot claim to be absent while its filter is on the command line. `null` means the engine
 * cannot say (an older server, or a zone streaming nothing), which is *not* the same as an empty chain
 * and must not be rendered as "nothing happened".
 *
 * Deliberately absent: the zone's volume. That is applied at the device, not in this pipeline.
 */
export interface ApiProcessingChain {
  /** The resampler ran: rate, channels or depth changed, or a filter forced the path. */
  resampled: boolean;
  /** Which resampler and how it was configured, when it ran. */
  resampler: { name: string; precision: number; cutoff: number } | null;
  /** The sample depth changed — the source declared one and the output carries another. */
  requantised: boolean;
  /** The channel count changed: a downmix or an upmix. */
  channelsRemapped: boolean;
  /** The output codec re-encodes rather than carrying samples (`aac`, `mp3`, `opus`). */
  reencoded: boolean;
  /** The zone's 10-band equalizer, when any band is off zero. Gains in dB, low band first. */
  equalizer: { bands: number[] } | null;
  /** Gain in dB by origin: the source's own loudness normalisation and the output's fixed trim. */
  gainDb: { source: number; output: number } | null;
  /** Pre-delay in ms, for aligning this source against another output. */
  delayMs: number | null;
  /** True while a crossfade is blending, which requantises by definition. */
  crossfading: boolean;
}

/** Counted in samples, each channel on its own, except for `jumps`. */
export interface ApiDeliveredSamples {
  samples: number;
  /** Not the value they arrived with: volume applied by the player, or a card with fewer bits. */
  altered: number;
  /** Left out, or played twice, to keep time. */
  dropped: number;
  repeated: number;
  /** Silence where the stream had run dry. */
  missing: number;
  /** Times playback moved to another place in the stream at once. */
  jumps: number;
  /** To the card itself, and not to a mixer of the system in front of it. */
  direct: boolean;
}

export interface ApiAudioFormat {
  bitPerfect: boolean;
  /**
   * The samples of this track that left the server so far, each held against the source as it was decoded,
   * and how many were not the same. Null where nothing is compared; absent on an older server.
   */
  compared?: { samples: number; differences: number } | null;
  /**
   * What the room's player says its sound card was given, since the stream began or was last skipped.
   * Only from a Sonn Client that counts.
   */
  delivered?: ApiDeliveredSamples | null;
  dspApplied: boolean;
  source: ApiStreamFormat | null;
  /**
   * How good the source itself is; `very-high` is Spotify's name for its 320 kbps. Null where nobody can say
   * (AirPlay, a line-in), absent on an older server.
   */
  sourceQuality?: 'high-res' | 'lossless' | 'very-high' | 'lossy' | null;
  output: ApiStreamFormat | null;
  /** What was done to the audio, stage by stage. Null when the server cannot say. */
  processing?: ApiProcessingChain | null;
}

/** A zone. The payload of `GET /zones`, and of every `zone.changed` event. */
export interface ApiZoneState {
  id: number;
  name: string;
  state: ApiPlaybackState;
  powerState: {
    power: 'on' | 'off';
    target: 'on' | 'off';
    managed: boolean;
    idleTimeoutMs: number | null;
  };
  /** Whole seconds into the current track. */
  position: number;
  /** Whole seconds; 0 when open-ended (live radio). */
  duration: number;
  volume: number;
  volumeLimits: ApiVolumeLimits;
  /**
   * Silenced on purpose.
   *
   * A muted zone reports `volume: 0` like any other silent one; this is what says it will come back to
   * the level it had. Part of the contract since the beginning and simply never mirrored here — the
   * player had no reading that cared, and now the output tile does.
   */
  muted: boolean;
  repeat: ApiRepeatMode;
  shuffle: boolean;
  /**
   * Which transport commands do something on the zone as it plays now: `skip` is next and previous.
   * A command with nobody to pass it to is accepted and ignored, so a false one is a control to
   * leave out. Absent on a server that does not say; every control is offered then, as before.
   */
  transport?: { skip: boolean; shuffle: boolean; repeat: boolean };
  /**
   * Whether the room plays on when its queue runs out: the server then adds tracks that go with the
   * last one behind it. Absent on a server that has no such thing, and the switch is left out then.
   */
  autoplay?: boolean;
  track: ApiTrack | null;
  source: ApiSource | null;
  group: ApiGroup | null;
  output: ApiOutput | null;
  /** What is on the wire to the device, or null when the zone streams nothing. */
  format: ApiAudioFormat | null;
  /**
   * What this room has been doing since the music started, or null when nothing is.
   *
   * Counters over a *sequence* of zone states — how long, how many tracks, how many of them
   * untouched, how often the format changed and how often the clock had to be found again. They come
   * from the server because a client that opened mid-evening never saw the changes it would have to
   * count. A run survives a pause and ends at a stop.
   *
   * Notably absent: an underrun count. Nothing in the server measures one, so nothing reports one.
   */
  session?: ApiZoneSession | null;
  /**
   * Why the last playback attempt failed, when it did. Absent on a healthy zone.
   *
   * This is what makes `play`'s `204` survivable. Resolution is asynchronous — the call is
   * accepted before anything has been looked up — so a synchronous error is impossible; the
   * failure instead arrives here on a `zone.changed`. Reasons are meaningful (`Sign-in
   * required`, `Output unavailable`), and it lands beside `track: null` rather than inside
   * `track.title`, so `if (zone.track)` stays a truthful idle check.
   */
  error?: string;
}

/** One entry in a zone's queue. `id` identifies the *entry*, not the track. */
/** Counters for one run of playback in a room. See `ApiZoneState.session`. */
export interface ApiZoneSession {
  /** Unix milliseconds when this run began. */
  startedAt: number;
  tracks: number;
  /** How many of those reached the output with their samples untouched. */
  bitPerfect: number;
  formatChanges: number;
  clockResyncs: number;
}

export interface ApiQueueItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  /** Seconds; 0 when unknown. */
  duration: number;
  coverUrl: string;
  animatedCoverUrl?: string;
  /** Opaque provider id, as on `ApiSource.id`. */
  source: string;
}

/** A page of a queue. `total` is the whole queue, so you know whether to ask for more. */
export interface ApiQueue {
  zoneId: number;
  items: ApiQueueItem[];
  start: number;
  total: number;
  /** Index of the entry playing now, or null. */
  currentIndex: number | null;
}

/** One of a zone's favourites. `id` is the handle for play/rename/reorder/remove. */
export interface ApiFavorite {
  id: number;
  name: string;
  /** Whose it is and what it is from, as on a recent. A server before these were added sends neither. */
  artist?: string;
  album?: string;
  source: string;
  coverUrl: string;
  /** False for one that a button stepping through the favourites passes over. */
  inRound?: boolean;
}

export interface ApiFavorites {
  zoneId: number;
  items: ApiFavorite[];
  start: number;
  total: number;
}

type DayPart = 'night' | 'morning' | 'afternoon' | 'evening';

/** Something the house would want to hear now, and why. `uri` goes to `play`. */
export interface ApiForNowItem {
  uri: string;
  title: string;
  artist: string;
  kind: string;
  service: string;
  coverUrl: string | null;
  reason:
    | { kind: 'unfinished' }
    | { kind: 'moment'; part: DayPart; weekday?: number }
    | { kind: 'forgotten'; lastPlayed: number }
    | { kind: 'new'; artist: string }
    | { kind: 'artist'; artist: string };
}

export type ApiListeningPeriod = 'week' | 'month' | 'year';

/** What the house listened to in the period so far; the lists longest first. */
export interface ApiListening {
  enabled: boolean;
  period: ApiListeningPeriod;
  /** Unix milliseconds when the first of it was kept; null while nothing is. */
  since: number | null;
  /** The days `secondsPerDay` is taken over. */
  days: number;
  seconds: number;
  secondsPerDay: number;
  /** Rooms that played together count one each here, and once between them in the rest. */
  rooms: Array<{ zoneId: number; name: string; seconds: number }>;
  artists: Array<{ name: string; coverUrl: string | null; seconds: number }>;
  albums: Array<{ title: string; artist: string; coverUrl: string | null; seconds: number }>;
  sources: Array<{ kind: 'record' | 'cd' | 'linein' | 'radio' | 'library' | 'streaming'; name: string; seconds: number }>;
}

/**
 * Something a zone played before. Read-only apart from clearing — there is no handle
 * to rename or reorder, only enough to show it and play it again.
 */
export interface ApiRecentItem {
  source: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  /** Which service it came from; empty when local. */
  service: string;
  /**
   * Unix milliseconds when it last started in its zone. Null from a server that keeps the time
   * for an entry older than that, and absent from a server that does not keep it at all.
   */
  playedAt?: number | null;
}

export interface ApiRecents {
  zoneId: number;
  items: ApiRecentItem[];
  start: number;
  total: number;
}

/**
 * The result of a group change — 200 with a body, not 204, because what you asked for
 * is not always what you get: a member that could not join says why.
 */
export interface ApiGroupResult {
  /** The room's group afterwards, or null when it plays alone. */
  group: ApiGroup | null;
  rejected: Array<{ id: number; reason: 'zone-not-found' | 'speaker-group' }>;
}

/** An input of the speaker in a zone, such as the Apple TV on its television. There in that zone only. */
export interface ApiSpeakerInput {
  /** Opaque. For `PUT /zones/{id}/input` and as a favourite; `source.id` reports it. */
  id: string;
  name: string;
  /** Open set. */
  type: string;
  icon: ApiInputIcon;
  /** An admin can make it an input of the server, for every zone. */
  shareable?: boolean;
  /** The input of the server it was made; absent or null while it is only of this room. */
  sharedAs?: string | null;
}

/** A configured physical input any zone can be switched to. */
export interface ApiInput {
  /** Opaque. Hand back to `PUT /zones/{id}/input`; also what `source.id` reports. */
  id: string;
  name: string;
  /** What is connected to it. Open set; a server from before it was asked gives none, and the icon is all there is. */
  type?: ApiInputType;
  /** What it can be told once a zone is on it. Open set. */
  commands?: string[];
  /** Icon hint. Open set — never switch exhaustively on it. */
  icon: ApiInputIcon;
  /**
   * Whether this input answers transport commands once a zone is on it. False for a
   * turntable or bare jack, where selecting it is the whole interaction.
   */
  controllable: boolean;
  /** Whether the input reports what is playing, so `track` can be more than blank. */
  reportsMetadata: boolean;
  /** Whether something sounds on it, also when no zone listens. Null, or not there, while the server cannot tell. */
  signal?: boolean | null;
}

/** One input with what lies in or on it, whether a zone listens to it or not. */
export interface ApiInputDetail extends ApiInput {
  changer: ApiChanger | null;
  record: { id: string | null; track: number | null } | null;
  /** How much louder the right side of a turntable is, in dB, over its last records; null until there are enough. */
  balance?: { difference: number; records: number } | null;
  discs: ApiDisc[];
  /** The last one played first. */
  records: ApiRecord[];
}

export type ApiInputType = 'turntable' | 'cd-player' | 'cassette' | 'radio' | 'tv' | 'computer' | 'phone' | 'other';

export type ApiInputIcon =
  | 'line-in'
  | 'cd-player'
  | 'computer'
  | 'imac'
  | 'ipod'
  | 'mobile'
  | 'radio'
  | 'screen'
  | 'turntable'
  // eslint-disable-next-line @typescript-eslint/ban-types
  | (string & {});

/**
 * Somewhere audio can be sent.
 *
 * A zone is one kind, but the server does not require zones at all — and a client can be the
 * thing that plays, with no zone configured anywhere. A destination's `id` **is** its zone id
 * where it has one, so the two surfaces address the same thing.
 *
 * Transport (`play`, `pause`, `volume`, …) works identically on both. What only a configured
 * zone has — grouping, favourites, recents, the queue — stays on `/zones/…`, because a local
 * destination cannot honour it.
 */
export interface ApiDestination {
  id: string;
  name: string;
  /** `zone` for a configured zone, `local` for a client playing audio itself. Open set. */
  kind: 'zone' | 'local' | (string & {});
  protocol: string;
  available: boolean;
}

/**
 * A registered local destination — this tab, as somewhere audio can be sent.
 *
 * `clientId` is the handle to announce over Sendspin, and the value to pass back on a later
 * registration to **reclaim the same one**. Without that, every page reload leaves an orphan
 * behind until it times out.
 */
export interface ApiLocalDestination extends ApiDestination {
  kind: 'local';
  clientId: string;
  /** Built from the address the request arrived on, so it is reachable from where you are. */
  streamUrl: string;
}

/** A zone's 10-band equalizer, in dB per ISO band, low band first. */
export interface ApiZoneEqualizer {
  zoneId: number;
  bands: number[];
}

export interface ApiPlaylist {
  id: string;
  name: string;
  tracks: number;
  coverUrl?: string;
}

/** Kinds of interruption `POST /zones/{id}/alert` accepts. */
export type ApiAlertKind = 'tts' | 'bell' | 'alarm' | 'fire' | 'buzzer' | 'url';

export interface ApiAlertRequest {
  kind: ApiAlertKind;
  /** What to say. Required for `tts`. */
  text?: string;
  /** Language hint for `tts`, e.g. `nl`. Defaults to the server's. */
  language?: string;
  /** What to play. Required for `url`. */
  url?: string;
  /** Extra zones to announce in at the same time; the path zone leads. */
  zones?: number[];
  /** Overrides the zone's configured alert volume for this announcement only. */
  volume?: number;
}

export interface ApiHealthReport {
  status: 'ok' | 'degraded' | 'unhealthy';
  version: string;
  /** Counts from when the server last became *ready*, not from process start. */
  uptimeSec: number;
  phase: string;
  /** Keyed by a stable `name`; branch on that, not on the prose `detail`. */
  checks: Array<{ name: string; status: 'ok' | 'degraded' | 'unhealthy'; detail?: string }>;
}

/**
 * Who is signed in: `GET /auth/session`, and what a sign-in answers.
 *
 * `required` false is a server without accounts, which asks nobody. `admin` is an account that may
 * manage the server; `adminUntil` how long it may before its password is asked again.
 */
export interface ApiSession {
  required: boolean;
  signedIn: boolean;
  username?: string;
  admin?: boolean;
  adminUntil?: string | null;
  /** Present while the server is new and nobody has set it up. */
  setup?: ApiSetup;
  /** Present once a Miniserver has paired, until the first of its users signs in. */
  paired?: ApiPaired;
  /** Before a sign-in: the server is integrated with Loxone, and its users sign in with their Loxone user account. */
  loxone?: boolean;
  /** Where the rooms come from; absent on a server from before it said so. */
  roomsFrom?: 'sonn' | 'loxone' | 'homeassistant';
}

/** A new server, still to be set up: whether its Loxone side is started, and the serial it shows. */
export interface ApiSetup {
  loxone: boolean;
  serial: string;
  /** Integrated with Home Assistant, and how many of its areas are rooms so far. */
  homeAssistant?: { rooms: number };
}

/** A Miniserver just paired: its rooms by device, the AudioServer first, then its extensions. */
export interface ApiPaired {
  devices: {
    serial: string;
    name: string;
    extension: boolean;
    /** The ids of the rooms on its outputs, in order. */
    rooms: number[];
  }[];
}

export interface ApiReadyReport {
  ready: boolean;
  phase: 'starting' | 'ready' | 'failed';
  error?: string;
}

// --- events -----------------------------------------------------------------

/** Opens every SSE connection, so a client can render before the first change. */
export interface ApiServerSnapshotEvent {
  type: 'server.snapshot';
  zones: ApiZoneState[];
}

/** Carries the **complete** zone, never a patch. */
export interface ApiZoneChangedEvent {
  type: 'zone.changed';
  zone: ApiZoneState;
}

/**
 * The one event that is not a whole zone: while a track plays and nothing but the clock
 * moved, only the position is sent. A client that ignores this stays correct — its
 * progress bar just updates a beat later.
 */
export interface ApiZoneProgressEvent {
  type: 'zone.progress';
  id: number;
  position: number;
}

/**
 * A zone's queue changed — someone appended, reordered, removed or cleared.
 *
 * Deliberately *not* the queue itself: a queue is paged and can hold thousands of entries, so
 * this says "yours is stale, and it now has `size` entries" and leaves the re-read to a client
 * that knows which page it is showing. `size` alone is enough to update a count without
 * fetching anything.
 */
export interface ApiQueueChangedEvent {
  type: 'queue.changed';
  /** Zone id. */
  id: number;
  /** Length of the whole queue after the change. */
  size: number;
}

/** A zone's favourites changed. Same reasoning as `queue.changed`. */
export interface ApiFavoritesChangedEvent {
  type: 'favorites.changed';
  id: number;
  count: number;
}

/** A zone's recently-played changed — something new started, or history was cleared. */
export interface ApiRecentsChangedEvent {
  type: 'recents.changed';
  id: number;
}

/**
 * The catalogue is not what it was: a service was read through, or the reading started or ended.
 *
 * About the house's music rather than a zone, and without rows for the same reason a queue event
 * has none: whoever is showing a page asks for that page.
 */
export interface ApiCatalogueChangedEvent {
  type: 'collection.changed';
  state: 'building' | 'ready';
  updatedAt: string | null;
}

/** Something began to sound on an input, or it went quiet, whether a zone listens to it or not. */
export interface ApiInputsChangedEvent {
  type: 'inputs.changed';
  id: string;
  signal: boolean | null;
}

/**
 * An event `type` this build does not know. The contract says new types are additive, so
 * they arrive here and are ignored rather than crashing the reducer.
 */
export interface ApiUnknownEvent {
  type: string;
}

export type ApiEvent =
  | ApiServerSnapshotEvent
  | ApiZoneChangedEvent
  | ApiZoneProgressEvent
  | ApiQueueChangedEvent
  | ApiFavoritesChangedEvent
  | ApiRecentsChangedEvent
  | ApiCatalogueChangedEvent
  | ApiInputsChangedEvent
  | ApiUnknownEvent;
