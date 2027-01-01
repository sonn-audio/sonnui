/**
 * What happens to the audio between the source and the speaker, stage by stage.
 *
 * This panel used to be built from two booleans — `bitPerfect` and `dspApplied` — and its own comment
 * admitted the cost: the genre convention (Roon's signal path) lists the resampler, the requantisation,
 * the gain and the analogue stage, and none of that existed in `/api/v1`, so the panel showed "DSP
 * applied" over a chain that might have done any of six different things. The contract now carries the
 * chain itself (`format.processing`, added for this), which is why every row below is a fact the server
 * reported rather than an inference:
 *
 *  - `resampled` + `resampler` — soxr, and how it was configured.
 *  - `requantised` / `channelsRemapped` — depth and channel count changing.
 *  - `gainDb` — split by origin: the source's own loudness normalisation, and the output's fixed trim.
 *  - `delayMs` — pre-delay for aligning this room against another.
 *  - `equalizer` — the ten bands, when any is off zero.
 *  - `reencoded` — the output codec throwing samples away.
 *  - `crossfading` — the blend, which requantises by definition.
 *
 * Two rules keep it honest:
 *
 *  - **A stage that did nothing still shows.** "None" and "not needed" are answers; hiding the row
 *    would make "we did not resample" indistinguishable from "we cannot tell you", and the difference
 *    is the whole point of the panel. Only stages that do not *apply* are absent — a crossfade that is
 *    not happening, a delay of zero.
 *  - **Nothing is inferred.** When `processing` is null (an older server, or a zone streaming nothing)
 *    the chain says so instead of reporting a tidy row of "no".
 *
 * The dots carry the state: `on` for a stage that is doing something, `idle` for one that is present
 * and passive — no DSP is *good* news — and `off` for one that cannot report, which is the case worth
 * seeing before pressing play.
 */
import { Fragment } from 'react';
import { describeFormat, isLosslessCodec } from '@/lib/streamFormat';
import { locale, t, useT } from '@/i18n';
import { useServer } from '@/state/ServerContext';
import type { ApiDeliveredSamples, ApiProcessingChain, ApiStreamFormat, ApiZoneState } from '@/api/types';

export type Stage = {
  label: string;
  value: string;
  /**
   * Secondary facts, rendered under the value and quieter.
   *
   * The resampler's settings, an equalizer's bands, the measured bitrate. The bitrate in particular is
   * a live reading that moves every second, so putting it in `value` makes
   * the main line twitch — the wrong quality for a panel whose job is "this is what is happening,
   * steadily".
   */
  detail?: string | undefined;
  /** `on` — active; `idle` — present and passive; `off` — absent or unreachable. */
  state: 'on' | 'idle' | 'off';
};

/**
 * Keep a figure whole across a line break.
 *
 * A narrow column gives a reading little room, and the default line breaker splits at
 * every space and after every hyphen — so `96 kHz` came apart between the number and its unit and
 * `24-bit` broke after the hyphen, a panel of numbers wearing its worst possible line breaks. Binding
 * the space inside a measurement and the hyphen inside `24-bit` leaves the sentence's own spaces as
 * the only places a line may end, which is where a person would have ended it.
 *
 * Done to the string rather than with markup: a `nowrap` span around each part makes the *whole*
 * reading unbreakable when it contains no separator, and an unbreakable reading in a 140px column is
 * a reading with an ellipsis in it.
 */
export function figures(text: string): string {
  return text.replace(/(\d[\d.]*) (kHz|Hz|kbps|dB|ms|bit)/g, '$1\u00a0$2').replace(/(\d+)-bit/g, '$1\u2011bit');
}

/** `44100` → `44.1 kHz`. Local to this file: the chain compares rates, it does not describe formats. */
function khz(hz: number): string {
  if (!Number.isFinite(hz) || hz <= 0) {
    return '—';
  }
  const value = hz / 1000;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} kHz`;
}

/** `+3.0 dB` / `-2.5 dB` / `0 dB`, with the sign always shown because its direction is the point. */
function db(value: number): string {
  if (value === 0) {
    return '0 dB';
  }
  return `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`;
}

/** Which bands are off flat, as `63 Hz +2 · 4 kHz -3`. Ten ISO centres, low band first. */
const EQ_BANDS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

function describeEqualizer(bands: number[]): string {
  const set = bands
    .map((gain, index) => ({ gain, hz: EQ_BANDS[index] ?? 0 }))
    .filter((band) => band.gain !== 0)
    .map((band) => `${band.hz >= 1000 ? `${band.hz / 1000}k` : band.hz} ${band.gain > 0 ? '+' : ''}${band.gain}`);
  return set.join(' · ');
}

/**
 * The conversion rows, from the reported chain.
 *
 * Split out because this is where the panel earns its keep, and because the *order* is the pipeline's
 * rather than the payload's: delay, then gain, then the resampler, then the equalizer — which is the
 * order the filters actually run in (`buildFilterArgs` server-side), so reading down the list is
 * reading the signal.
 */
function conversionStages(chain: ApiProcessingChain, source: ApiStreamFormat | null, output: ApiStreamFormat | null): Stage[] {
  const stages: Stage[] = [];

  // Only when there is one: a delay of zero is not a stage, it is the absence of one.
  if (chain.delayMs !== null && chain.delayMs > 0) {
    stages.push({
      label: t('signalPath.stage.delay'),
      value: `${Math.round(chain.delayMs)} ms`,
      detail: t('signalPath.delayDetail'),
      state: 'on',
    });
  }

  stages.push(
    chain.gainDb
      ? {
          label: t('signalPath.stage.gain'),
          value: db(chain.gainDb.source + chain.gainDb.output),
          // Where it came from, because the two are set in different places and fixed differently:
          // one is the provider's loudness normalisation, the other is this output's trim.
          detail: [
            chain.gainDb.source !== 0 ? t('signalPath.gainSource', { gain: db(chain.gainDb.source) }) : null,
            chain.gainDb.output !== 0 ? t('signalPath.gainOutputTrim', { gain: db(chain.gainDb.output) }) : null,
          ]
            .filter(Boolean)
            .join(' · '),
          state: 'on',
        }
      : { label: t('signalPath.stage.gain'), value: t('signalPath.gainUnity'), state: 'idle' },
  );

  const rateChanged = Boolean(source && output && source.sampleRate !== output.sampleRate);
  /*
   * Why the resampler ran when the rates match.
   *
   * The engine takes the bypass only when the source's rate, channels and depth are the output's and no
   * filter is in the way, so each of those is a reason of its own: a filter forces the path; a depth
   * that changes is converted here, with its dither when it goes down; so is a channel count; a lossy
   * decode bound for 16 bits is dithered here. Only when nobody declared the source in time is it the
   * bypass being impossible — the bypass is decided when the command line is built, so a format learned
   * afterwards (from ffmpeg's own probe) cannot un-run the resampler. Radio is that case. A reason we
   * cannot see is left out rather than guessed: "undeclared" under a declared 24-bit source read as a
   * bug in the server.
   */
  const forcedByFilter = Boolean(chain.equalizer || chain.gainDb || chain.delayMs);
  const depthChanged = source?.bitDepth != null && output?.bitDepth != null && source.bitDepth !== output.bitDepth;
  const reduced = depthChanged && (output?.bitDepth ?? 0) < (source?.bitDepth ?? 0);
  const sameRateReason = forcedByFilter
    ? t('signalPath.sameRate.filter')
    : reduced
      ? t('signalPath.sameRate.depthReduced')
      : depthChanged
        ? t('signalPath.sameRate.depthWidened')
        : chain.channelsRemapped
          ? t('signalPath.sameRate.channelsRemapped')
          : !source
            ? t('signalPath.sameRate.undeclared')
            : source.bitDepth == null && output?.bitDepth === 16
              ? t('signalPath.sameRate.lossyDithered')
              : null;
  stages.push(
    chain.resampled
      ? {
          label: t('signalPath.stage.resample'),
          /*
           * Three different truths, and they must not be collapsed. Rates differ: name both. Rates are
           * equal and the resampler still ran: a filter forced the path, which is worth saying. The
           * source rate is unknown (a stream that declares nothing): say *that*, rather than claiming
           * the rates matched — which we cannot know.
           */
          value: rateChanged && source && output ? `${khz(source.sampleRate)} → ${khz(output.sampleRate)}` : t('signalPath.resampleSameRate'),
          /* Why it ran, or with what. */
          detail:
            (rateChanged ? null : sameRateReason) ??
            (chain.resampler ? t('signalPath.resampler', { name: chain.resampler.name, precision: chain.resampler.precision }) : undefined),
          state: 'on',
        }
      : { label: t('signalPath.stage.resample'), value: t('signalPath.resampleBypassed'), state: 'idle' },
  );

  /*
   * Depth: read off the two formats rather than off the flag.
   *
   * `requantised` is the engine's own decision, made from what it knew when it built the chain — so a
   * stream whose depth was learned later reports `false` while the numbers plainly change. And the two
   * directions are not the same thing: 24 → 16 throws information away, 16 → 24 pads and loses nothing,
   * and a row that calls both "requantised" is the kind of alarm people learn to ignore.
   */
  stages.push(
    depthChanged || chain.requantised
      ? {
          label: t('signalPath.stage.depth'),
          value: source?.bitDepth != null && output?.bitDepth != null ? `${source.bitDepth}-bit → ${output.bitDepth}-bit` : t('signalPath.depthChanged'),
          detail: t(reduced ? 'signalPath.depthReduced' : 'signalPath.depthPadded'),
          // Padding is not an alteration worth an accent: it is a wider container for the same audio.
          state: reduced ? 'on' : 'idle',
        }
      : { label: t('signalPath.stage.depth'), value: t('signalPath.depthKept'), state: 'idle' },
  );

  // Stereo in, stereo out is the overwhelming case and says nothing; a remap is worth a row.
  if (chain.channelsRemapped && source && output) {
    stages.push({
      label: t('signalPath.stage.channels'),
      value: `${source.channels} → ${output.channels}`,
      detail: t(output.channels < source.channels ? 'signalPath.downmixed' : 'signalPath.upmixed'),
      state: 'on',
    });
  }

  stages.push(
    chain.equalizer
      ? {
          label: t('signalPath.stage.equalizer'),
          value: t('signalPath.eqBands', { count: chain.equalizer.bands.filter((gain) => gain !== 0).length }),
          detail: describeEqualizer(chain.equalizer.bands),
          state: 'on',
        }
      : { label: t('signalPath.stage.equalizer'), value: t('signalPath.eqFlat'), state: 'idle' },
  );

  // Transient, so it is absent rather than "not crossfading": a row that is false 99% of the time
  // teaches people to stop reading the panel.
  if (chain.crossfading) {
    stages.push({
      label: t('signalPath.stage.crossfade'),
      value: t('signalPath.crossfadeValue'),
      detail: t('signalPath.crossfadeDetail'),
      state: 'on',
    });
  }

  stages.push(
    chain.reencoded && output
      ? {
          label: t('signalPath.stage.encode'),
          value: t('signalPath.reencoded', { codec: output.codec.toUpperCase() }),
          detail: output.bitrate === null ? t('signalPath.lossy') : t('signalPath.lossyKbps', { kbps: Math.round(output.bitrate / 1000) }),
          state: 'on',
        }
      : {
          label: t('signalPath.stage.encode'),
          value: output ? t('signalPath.samplesCarried', { codec: output.codec.toUpperCase() }) : t('signalPath.nothingStreaming'),
          detail: output && isLosslessCodec(output.codec) ? t('signalPath.losslessContainer') : undefined,
          state: output ? 'idle' : 'off',
        },
  );

  return stages;
}

/** Everything between the two ends, which stand over it (`Ends`). */
export function stagesOf(zone: ApiZoneState): Stage[] {
  const format = zone.format;
  const source = format?.source ?? null;
  const output = format?.output ?? null;
  const chain = format?.processing ?? null;
  const device = zone.output?.device;

  const stages: Stage[] = [];

  if (chain) {
    stages.push(...conversionStages(chain, source, output));
  } else {
    /*
     * The server did not describe its chain.
     *
     * Reported rather than filled in with a tidy row of "no": an older server and a server that did
     * nothing to the audio are different claims, and only one of them is knowable here. `dspApplied`
     * is all there is to fall back on, so that is exactly what this row says.
     */
    stages.push({
      label: t('signalPath.stage.processing'),
      value: format ? t(format.dspApplied ? 'signalPath.processingApplied' : 'signalPath.processingNone') : t('signalPath.nothingStreaming'),
      // The claim about the server belongs only where it is true: a zone streaming nothing has no chain
      // to describe, which is not the same as a server that cannot describe one.
      ...(format ? { detail: t('signalPath.processingUnreported') } : {}),
      state: format?.dspApplied ? 'on' : format ? 'idle' : 'off',
    });
  }

  if (zone.output) {
    // The device name is worth more than the protocol to someone reading this, so it leads
    // when there is one; `connected === false` is the reason this row can be `off`.
    const name = device?.name;
    stages.push({
      label: t('signalPath.stage.output'),
      value: name ? `${name} · ${zone.output.protocol}` : zone.output.protocol,
      detail: device?.connected === false ? t('signalPath.notConnected') : clockOf(zone.output.sync),
      state: device?.connected === false ? 'off' : 'on',
    });
  }

  return stages;
}

/**
 * Which rooms cannot play the source as it arrived, this one first.
 *
 * A speaker is only ever handed a format it declared: the server checks `supported_formats` before
 * it follows the source's own rate, and a grouped room is fed the group's stream verbatim — so one
 * member that never declared 44.1 kHz holds the whole group at 48 kHz, and the room you are looking
 * at may not be the one that cannot do it. Naming the wrong device is worse than naming none: the
 * point of the reason line is that it tells you what to change.
 *
 * Read off each room's own `output.capabilities.formats` — the devices' own word, not a second copy
 * of the server's negotiation rule, so it stays true if that rule changes. A room that declared no
 * formats at all is not accused; no answer is not a no. An empty result means nothing can be pinned
 * on a device, and the caller says what happened without blaming anyone.
 */
function roomsThatCannotPlay(
  zone: ApiZoneState,
  zones: ApiZoneState[],
  target: { sampleRate: number; bitDepth: number; channels: number },
): ApiZoneState[] {
  const byId = new Map(zones.map((entry) => [entry.id, entry]));
  const others = (zone.group?.members ?? []).filter((id) => id !== zone.id);
  return [zone, ...others.map((id) => byId.get(id))]
    .filter((room): room is ApiZoneState => room != null)
    .filter((room) => {
      const formats = room.output?.capabilities?.formats;
      if (!formats?.length) {
        return false;
      }
      return !formats.some(
        (fmt) => fmt.sampleRate === target.sampleRate && fmt.bitDepth === target.bitDepth && fmt.channels === target.channels,
      );
    });
}

/** What was done to the samples and what would undo it, or null when nothing was. */
function causeOf(zone: ApiZoneState, zones: ApiZoneState[]): { cause: string; remedy?: string } | null {
  const format = zone.format;
  const output = format?.output;
  if (!format || !output) {
    return null;
  }
  const chain = format.processing ?? null;
  const source = format.source;
  if (!chain) {
    return format.dspApplied ? { cause: t('signalPath.reason.processed') } : null;
  }

  /*
   * A speaker that cannot take the source as it is, or a room in the group that cannot: the group shares
   * one format. Naming the room is what makes it something you can change.
   */
  const heldBackBy = (wanted: string, target: { sampleRate: number; bitDepth: number }): { cause: string; remedy?: string } | null => {
    const blocked = roomsThatCannotPlay(zone, zones, { ...target, channels: output.channels });
    const first = blocked[0];
    if (!first) {
      return null;
    }
    if (blocked.some((room) => room.id === zone.id)) {
      return { cause: t('signalPath.reason.speakerCannot', { wanted }) };
    }
    return blocked.length === 1
      ? {
          cause: t('signalPath.reason.groupedWith', { room: first.name, wanted }),
          remedy: t('signalPath.remedy.ungroup', { room: first.name }),
        }
      : { cause: t('signalPath.reason.groupedWithRooms', { wanted }), remedy: t('signalPath.remedy.ungroupRooms') };
  };

  /* One cause, the one that weighs most to the ear. The rest stands in the path. */
  if (chain.reencoded) {
    return { cause: t('signalPath.reason.reencoded', { codec: output.codec.toUpperCase() }) };
  }
  if (source?.bitDepth != null && output.bitDepth != null && output.bitDepth < source.bitDepth) {
    return (
      heldBackBy(`${source.bitDepth}-bit`, { sampleRate: output.sampleRate, bitDepth: source.bitDepth }) ?? {
        cause: t('signalPath.reason.depthReduced', { depth: output.bitDepth }),
      }
    );
  }
  if (chain.resampled && source && source.sampleRate !== output.sampleRate) {
    return (
      heldBackBy(khz(source.sampleRate), { sampleRate: source.sampleRate, bitDepth: source.bitDepth ?? output.bitDepth }) ?? {
        cause: t('signalPath.reason.resampled', { rate: output.sampleRate / 1000 }),
      }
    );
  }
  if (chain.equalizer) {
    return { cause: t('signalPath.reason.eqNotFlat'), remedy: t('signalPath.remedy.eqFlat') };
  }
  if (chain.gainDb) {
    const both = chain.gainDb.source + chain.gainDb.output;
    return { cause: t(chain.gainDb.source !== 0 ? 'signalPath.reason.gainSource' : 'signalPath.reason.gainOutput', { gain: db(both) }) };
  }
  if (chain.crossfading) {
    return { cause: t('signalPath.reason.crossfade'), remedy: t('signalPath.remedy.crossfade') };
  }
  if (chain.channelsRemapped && source) {
    return { cause: t('signalPath.reason.channels', { from: source.channels, to: output.channels }) };
  }
  if (chain.resampled) {
    /* The same reasons the stage itself gives for running at one rate. */
    if (!source) {
      return { cause: t('signalPath.reason.undeclared') };
    }
    if (source.bitDepth == null && output.bitDepth === 16) {
      return (
        heldBackBy('24-bit', { sampleRate: output.sampleRate, bitDepth: 24 }) ?? { cause: t('signalPath.reason.lossyDithered') }
      );
    }
    return { cause: t('signalPath.reason.processed') };
  }
  // A delay is no cause: it puts silence in front of the samples and leaves them as they are.
  return null;
}

/** What the player did to the samples it was sent, or null when its card was given them as they came. */
function playerCauseOf(zone: ApiZoneState): { cause: string; remedy?: string } | null {
  const delivered = zone.format?.delivered;
  if (!delivered) {
    return null;
  }
  if (delivered.altered > 0) {
    return zone.volume < 100
      ? { cause: t('signalPath.reason.playerVolume'), remedy: t('signalPath.remedy.playerVolume') }
      : { cause: t('signalPath.reason.playerAltered') };
  }
  const moved = delivered.dropped + delivered.repeated;
  if (moved > 0) {
    return { cause: t('signalPath.reason.keptTime', { count: moved, samples: moved.toLocaleString(locale()) }) };
  }
  if (delivered.missing > 0 || delivered.jumps > 0) {
    return { cause: t('signalPath.reason.interrupted') };
  }
  return null;
}

/** Whether the sound is the source's own all the way to where it was last measured. */
export function isWhole(zone: ApiZoneState): boolean {
  return zone.format?.bitPerfect === true && playerCauseOf(zone) === null;
}

/** What the card was given, said in one line: the count, and what was done to it. */
function describeDelivered(delivered: ApiDeliveredSamples): string[] {
  const count = (value: number): string => value.toLocaleString(locale());
  const done = (['altered', 'dropped', 'repeated', 'missing'] as const)
    .filter((kind) => delivered[kind] > 0)
    .map((kind) => t(`signalPath.delivered.${kind}`, { samples: count(delivered[kind]) }));
  if (delivered.jumps > 0) {
    done.push(t('signalPath.delivered.jumps', { count: delivered.jumps }));
  }
  return [
    t(delivered.direct ? 'signalPath.delivered.card' : 'signalPath.delivered.system', { samples: count(delivered.samples) }),
    ...(done.length ? done : [t('signalPath.delivered.whole')]),
  ];
}

/**
 * The headline: is this the file, or something we made from it?
 *
 *  - **Bit-perfect**: a lossless source, and what was sent was measured to be that source. Said only on a
 *    measurement, since "nothing should have touched it" is what every player claims.
 *  - **Best possible**: the source was lossy before it reached us and goes out as it was decoded. There is
 *    nothing left to gain here.
 *  - **Altered**: this server or the room's player changed the samples; what did it, and what would undo it.
 *
 * Where nothing was changed and nothing could be measured either (an output that takes FLAC, an older
 * server) it says "Untouched", and that it was not measured.
 */
export function Verdict({ zone }: { zone: ApiZoneState }) {
  // The other rooms: a group shares one format, so any of them may be what holds it back.
  const { zones } = useServer();
  const t = useT();
  const format = zone.format;
  // Absent rather than "no" when nothing is streaming: an idle room has no fault.
  if (!format?.output) {
    return null;
  }
  const source = format.source;
  const compared = format.compared ?? null;
  const count = (value: number): string => value.toLocaleString(locale());
  const lossy = source ? !isLosslessCodec(source.codec) : false;
  const altered =
    causeOf(zone, zones) ??
    (compared?.differences ? { cause: t('signalPath.reason.measured') } : format.dspApplied && !format.processing?.delayMs ? { cause: t('signalPath.reason.processed') } : null) ??
    playerCauseOf(zone);

  const [tone, verdict, note] = altered
    ? (['altered', t('signalPath.verdict.altered'), [altered.cause, 'remedy' in altered ? altered.remedy : undefined].filter(Boolean).join('. ')] as const)
    : lossy && source
      ? (['best', t('signalPath.verdict.best'), t('signalPath.verdict.bestNote', { codec: source.codec.toUpperCase() })] as const)
      : format.bitPerfect && compared
        ? (['perfect', t('signalPath.verdict.bitPerfect'), t('signalPath.verdict.bitPerfectNote')] as const)
        : (['clean', t('signalPath.verdict.untouched'), t('signalPath.verdict.cleanNote')] as const);

  return (
    <div className="signal-verdict" data-tone={tone}>
      <p className="signal-verdict-head">{verdict}</p>
      <p className="signal-verdict-note">{figures(note)}</p>
      <p className="signal-verdict-proof mono" data-ok={(compared && !compared.differences) || undefined}>
        {compared ? (
          <>
            <span>{t('signalPath.proof.compared', { count: compared.samples, samples: count(compared.samples) })}</span>
            {' · '}
            <span>{t('signalPath.proof.differences', { count: compared.differences, differences: count(compared.differences) })}</span>
          </>
        ) : (
          t(altered ? 'signalPath.proof.changedOnPurpose' : 'signalPath.proof.notMeasured')
        )}
      </p>
      {format.delivered && (
        <p className="signal-verdict-proof mono" data-ok={playerCauseOf(zone) === null || undefined}>
          {describeDelivered(format.delivered).map((part, index) => (
            <Fragment key={part}>
              {index > 0 && ' · '}
              <span>{part}</span>
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}

/** One end of the path: what came in, or what goes out. */
export function End({ zone, side }: { zone: ApiZoneState; side: 'in' | 'out' }) {
  const t = useT();
  const format = zone.format;
  const shown = (side === 'in' ? format?.source : format?.output) ?? null;
  const kbps = shown?.bitrate ? `${Math.round(shown.bitrate / 1000)} kbps` : null;
  const detail = shown
    ? [
        side === 'in' ? t(isLosslessCodec(shown.codec) ? 'signalPath.lossless' : 'signalPath.lossy') : null,
        shown.highRes ? t('signalPath.highRes') : null,
        kbps,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;
  const [codec, ...rest] = shown ? describeFormat(shown).split(' · ') : [t('signalPath.notReported')];
  return (
    <div className="cx-sig-end" data-side={side}>
      <span className="cx-sig-lbl mono">{t(side === 'in' ? 'signalPath.end.in' : 'signalPath.end.out')}</span>
      <p className="cx-sig-end-codec">{codec}</p>
      {rest.length > 0 && <p className="cx-sig-end-figures">{figures(rest.join(' · '))}</p>}
      {detail && <p className="cx-sig-end-detail">{figures(detail)}</p>}
    </div>
  );
}

type Sync = NonNullable<NonNullable<ApiZoneState['output']>['sync']>;

/** Whether the sound arrives on time, as the player says: only it can tell. Nothing where it has not said. */
function clockOf(sync: Sync | null | undefined): string | undefined {
  switch (sync?.state) {
    case 'synchronized':
      return sync.leadMs === null
        ? t('signalPath.clock.locked')
        : t('signalPath.clock.lockedAhead', { lead: sync.leadMs });
    case 'error':
      return t('signalPath.clock.lost');
    case 'external_source':
      return t('signalPath.clock.elsewhere');
    default:
      return undefined;
  }
}
