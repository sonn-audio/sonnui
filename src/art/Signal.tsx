/**
 * What the audio is doing — in this window, for the record that is playing.
 *
 * Not a second player. The technical side of this product used to be a *face*: its own shell, its own
 * nav rail, its own browse, its own queue, reached by a switch in the corner that meant "leave this
 * app for the other one". Two shells solving the same problems twice is what that cost, and the thing
 * it was protecting — four instruments read side by side — never needed a shell at all. It needed a
 * room with something playing in it, which is exactly what the screen behind this one already is.
 *
 * So this is a *view*, one of the places this window has, and the door to it is the lamp that says
 * what is on the line.
 *
 * It answers one question, on one screen: does the sound arrive as it was. The verdict first, and under it
 * what it rests on: one line from the source to the sound card, with the two measurements on it. Then what
 * could have touched the samples here and did not. The spectrum has the height that is left. The instruments
 * answer another question and wait behind a word, in the place of the spectrum.
 *
 * **Two rooms are read here and they are not the same room.** The band takes its identity from `cur`,
 * which reads the group's music where `musicOf` says, the same music every room of the group shows.
 * The instruments take the *selected* zone, because a format, an output device and a clock lock are
 * that room's own facts even inside a group: two members of one group can be handed the same stream
 * and disagree about what happened to it on the way out.
 */
import { useState } from 'react';
import { useT } from '@/i18n';
import { AnalysisPanel } from '@/components/AnalysisPanel';
import { Goniometer, Levels, LoudnessGraph, Scope } from '@/art/Instruments';
import { Line, Verdict, figures, stagesOf } from '@/components/SignalPath';
import { Transport, Timeline } from '@/art/Stage';
import { zoneCoverCss, zoneSleeveCss } from '@/art/cover';
import { BackGlyph } from '@/art/glyphs';
import { useApi } from '@/state/ServerContext';
import { useCoverAnchor } from '@/shell/coverMorph';
import type { Cur } from '@/art/useCur';
import type { ApiZoneState } from '@/api/types';
import { spectrumGeometry, toDb, useAnalysis } from '@/state/useAnalysis';

/**
 * What this server did to the sound in one line, and in another what it left alone: that nothing was done is an
 * answer too.
 */
function Path({ zone }: { zone: ApiZoneState }) {
  const t = useT();
  const stages = stagesOf(zone);
  const did = stages.filter((step) => step.state !== 'idle' || step.detail);
  const alone = stages.filter((step) => !did.includes(step));
  return (
    <div className="cx-sig-work">
      {did.length > 0 && (
        <p>
          <span className="cx-sig-lbl mono">{t('signalPath.changed')}</span>
          {did.map((step) => (
            /* Keyed on the reading, so a stage that changes arrives rather than swaps. */
            <span className="cx-sig-did" key={`${step.label} ${step.value}`}>
              {step.label} <b>{figures(step.value)}</b>
              {step.detail && <i>{figures(step.detail)}</i>}
            </span>
          ))}
        </p>
      )}
      {alone.length > 0 && (
        <p>
          <span className="cx-sig-lbl mono">{t('signalPath.leftAlone')}</span>
          {alone.map((step) => (
            <span key={step.label}>{step.label}</span>
          ))}
        </p>
      )}
    </div>
  );
}

/** One instrument: its name on a hairline, and under it the drawing and its figures. */
function Part({ label, aside, children }: { label: string; aside?: string; children: React.ReactNode }) {
  return (
    <section className="cx-sig-part">
      <div className="cx-home-sec-head">
        <h2 className="cx-upnext-lbl mono">{label}</h2>
        {aside && <span className="cx-sig-aside">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** One figure under its name; those of an instrument stand side by side. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="cx-sig-row">
      <span>{label}</span>
      <em>{children}</em>
    </div>
  );
}

/** A measurement and its unit, so the number and the word it is in are never one string. */
function Num({ value, unit }: { value: number | string; unit?: string }) {
  return (
    <>
      {value}
      {unit && <i className="cx-sig-unit">{unit}</i>}
    </>
  );
}

/** A measured number, or a dash — never a zero standing in for "not yet". */
function reading(value: number | null | undefined, digits = 1): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—';
}

/** The same, with the sign kept: a peak of `+0.12` and one of `−0.12` are different news. */
function signed(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`;
}

type Reads = { zoneId: number; active: boolean; rate: number };

/** How loud each side is now, and the loudest instants: what clips does so here. */
function Level({ zoneId, active, rate }: Reads) {
  const t = useT();
  const analysis = useAnalysis(zoneId, active, rate);
  const truePeak = Math.max(analysis.truePeakLeft ?? -Infinity, analysis.truePeakRight ?? -Infinity);
  return (
    <Part label={t('signal.tile.level')}>
      <div className="cx-sig-figure">
        <Levels zoneId={zoneId} active={active} rate={rate} />
      </div>
      <div className="cx-sig-rows">
        {/* The peak between the samples, which a converter reaches and a sample meter cannot see. */}
        <Row label={t('signal.reading.truePeak')}>
          <span data-tone={truePeak > 0 ? 'bad' : undefined}>
            <Num value={signed(truePeak)} unit="dBTP" />
          </span>
        </Row>
        <Row label={t('signal.reading.clips')}>
          <span data-tone={analysis.clips > 0 ? 'bad' : undefined}>{analysis.clips}</span>
        </Row>
      </div>
    </Part>
  );
}

/** Loudness per ITU-R BS.1770-4. The integrated figure is the song's, and starts over with the next. */
function Loudness({ zoneId, active, rate }: Reads) {
  const t = useT();
  const analysis = useAnalysis(zoneId, active, rate);
  return (
    <Part label={t('signal.tile.loudness')} aside={t('signal.tile.loudnessAside')}>
      <div className="cx-sig-figure">
        <LoudnessGraph zoneId={zoneId} active={active} rate={rate} />
      </div>
      <div className="cx-sig-rows">
        <Row label={t('signal.reading.integrated')}>
          <Num value={reading(analysis.loudnessIntegrated)} unit="LUFS" />
        </Row>
        <Row label={t('signal.reading.range')}>
          <Num value={reading(analysis.loudnessRange)} unit="LU" />
        </Row>
        <Row label={t('signal.reading.shortTerm')}>
          <Num value={reading(analysis.loudnessShort)} unit="LUFS" />
        </Row>
      </div>
    </Part>
  );
}

/**
 * How the two channels relate. The correlation is +1 for one signal in two speakers, 0 for two unrelated
 * ones, and below zero the pair cancels where a room sums it. The balance is which of them is louder.
 */
function Stereo({ zoneId, active, rate }: Reads) {
  const t = useT();
  const analysis = useAnalysis(zoneId, active, rate);
  const value = analysis.correlation;

  const balance = (): string => {
    const { left, right } = analysis;
    if (!active || left === null || right === null || (left < 40 && right < 40)) {
      return '—';
    }
    /* Both are positions in the stream's dB window, so their difference is the balance. */
    const db = toDb(left) - toDb(right);
    return Math.abs(db) < 0.05 ? '0.0' : `${Math.abs(db).toFixed(1)}${db > 0.2 ? ' L' : db < -0.2 ? ' R' : ''}`;
  };
  const word =
    value === null
      ? undefined
      : value > 0.9
        ? t('signal.stereo.nearMono')
        : value > 0.35
          ? t('signal.stereo.wide')
          : value > -0.1
            ? t('signal.stereo.veryWide')
            : t('signal.stereo.outOfPhase');

  return (
    <Part label={t('signal.tile.stereo')} {...(word ? { aside: word } : {})}>
      <div className="cx-sig-figure" data-square>
        <Goniometer zoneId={zoneId} active={active} rate={rate} />
      </div>
      <div className="cx-sig-rows">
        <Row label={t('signal.reading.correlation')}>
          <span data-tone={value !== null && value < -0.1 ? 'bad' : undefined}>{signed(value)}</span>
        </Row>
        <Row label={t('signal.reading.balance')}>
          <Num value={balance()} unit="dB" />
        </Row>
      </div>
    </Part>
  );
}

/**
 * The waveform, and what is about its shape: the note, the crest factor (the room between the loudest
 * instant and the average one) and the offset, which should be zero.
 */
function Wave({ zoneId, active, rate }: Reads) {
  const t = useT();
  const analysis = useAnalysis(zoneId, active, rate);
  const peak = Math.max(analysis.truePeakLeft ?? -Infinity, analysis.truePeakRight ?? -Infinity);
  const level = toDb(analysis.loudness);
  const crest = Number.isFinite(peak) && level > spectrumGeometry().floorDb + 1 ? peak - level : null;
  return (
    <Part label={t('signal.tile.scope')} aside={t('signal.tile.scopeAside')}>
      <div className="cx-sig-figure">
        <Scope zoneId={zoneId} active={active} rate={rate} />
      </div>
      <div className="cx-sig-rows">
        <Row label={t('signal.reading.root')}>{(active && analysis.pitch) || '—'}</Row>
        <Row label={t('signal.reading.crestFactor')}>
          <Num value={reading(crest)} unit="dB" />
        </Row>
        <Row label={t('signal.reading.dcOffset')}>
          <span data-tone={Math.abs(analysis.dcOffset ?? 0) > 0.002 ? 'bad' : undefined}>
            <Num value={analysis.dcOffset === null ? '—' : (Math.abs(analysis.dcOffset) * 100).toFixed(2)} unit="%" />
          </span>
        </Row>
      </div>
    </Part>
  );
}

export function Signal({
  cur,
  zone,
  onLeave,
  bare = false,
}: {
  cur: Cur;
  /** The room the window has selected — whose output, format and clock these are. */
  zone: ApiZoneState;
  onLeave: () => void;
  /**
   * The band without its controls: inside the desk's frame the transport, the fader and the way back are
   * the player bar's and the top line's, so the band keeps only the record's identity. On a phone, which
   * has neither, the band stays whole.
   */
  bare?: boolean;
}) {
  const api = useApi();
  const t = useT();
  const coverAnchor = useCoverAnchor();
  const music = cur.music;
  const streaming = zone.state === 'playing';
  /* One rate for every instrument on the deck, so they are all reading the same moment. */
  const rate = zone.output?.capabilities?.visualizer?.rateMax ?? 30;
  const reads = { zoneId: zone.id, active: streaming, rate };
  const onTheLine = Boolean(zone.format?.output);
  const [measuring, setMeasuring] = useState(false);
  const measures = onTheLine && measuring;
  /* Two words on one line: the spectrum, or the instruments in its place. */
  const words = [false, true].map((on) => (
    <button type="button" className="cx-qtab mono" key={String(on)} aria-pressed={on === measures} data-on={on === measures || undefined} onClick={() => setMeasuring(on)}>
      {t(on ? 'signal.measurements' : 'analysisPanel.spectrum')}
    </button>
  ));

  return (
    <section className="cx-sig">
      {/* The light of the sleeve, as on the record's own page. */}
      <span className="cx-sig-light" style={{ backgroundImage: zoneCoverCss(api, music, 160) }} aria-hidden="true" />
      {/*
       * In the hand there is no frame around this view, so it carries its own way back and the
       * transport: reading never costs you the controls.
       */}
      {!bare && (
        <header className="cx-sig-band">
          <button type="button" className="cx-sig-back mono" onClick={onLeave}>
            <BackGlyph size={13} />
            {t('signal.back')}
          </button>
          <div className="cx-sig-now">
            <span className="cx-sig-cover" style={{ backgroundImage: zoneSleeveCss(api, music, 160) }} {...coverAnchor} />
            <span className="cx-sig-id">
              <span className="cx-sig-title">{cur.title}</span>
              <span className="cx-sig-sub">{[cur.artist, cur.album].filter(Boolean).join(' · ')}</span>
            </span>
            <Transport cur={cur} size="bar" />
          </div>
          {cur.showBar && <Timeline cur={cur} />}
        </header>
      )}

      <header className="cx-sig-head">
        <span className="cx-sig-lbl mono">
          {cur.source ? t('signal.headWithSource', { room: zone.name, source: cur.source }) : t('signal.head', { room: zone.name })}
        </span>
        {onTheLine ? (
          <>
            <Verdict zone={zone} />
            <Line zone={zone} />
          </>
        ) : (
          <div className="signal-verdict">
            <p className="signal-verdict-head">{t('signal.idle')}</p>
            <p className="signal-verdict-note">{t('signal.idleNote')}</p>
          </div>
        )}
      </header>

      {onTheLine && <Path zone={zone} />}

      {/* Without music too: the equalizer on it can be set in a quiet room. */}
      {measures ? (
        <section className="cx-sig-measures">
          <div className="cx-qtabs">{words}</div>
          <div className="cx-sig-deck">
            <Level {...reads} />
            <Loudness {...reads} />
            <Stereo {...reads} />
            <Wave {...reads} />
          </div>
        </section>
      ) : (
        <AnalysisPanel zoneId={zone.id} active={streaming} capabilities={zone.output?.capabilities} {...(onTheLine ? { words } : {})} />
      )}
    </section>
  );
}
