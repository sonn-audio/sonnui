/**
 * The rooms, as the music the house is playing.
 *
 * It was the room you are in on top and every other room under it with a round mark: marked, a room
 * played along. The mark and the name shared one line and did two things — the mark grouped, the name
 * took you there — and nothing said whose music a marked room would get, so marking a room that played
 * something else quietly stopped it. A group was not a thing on the sheet either, only ticks among the
 * other rooms.
 *
 * So the sheet is ordered by music, which is what a group is (no room leads it). On top `this music`:
 * the record and the rooms that play it, each with its level, and one level for all of them. Under it
 * `elsewhere`, every other music with its rooms, and `quiet`, the rooms with nothing on. A room's line
 * does one thing, it takes you there; what puts rooms together is a word on the right that says what
 * it does — `bring here`, `join`, `take out`, `leave`, `split up` — and a word that would stop other
 * music says so first.
 *
 * One component in two places: over the page on a desk and from the foot of the screen on a phone.
 * What is set once and left alone — the scenes, the clocks — stands under it, and only when there is any.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '@/state/ServerContext';
import { t as translate, useT } from '@/i18n';
import { ApiError } from '@/api/client';
import { DELAY_MAX_MS, DELAY_NUDGE_MS, useOutputDelay } from '@/state/useOutputDelay';
import { sceneable, useScenes } from '@/state/useScenes';
import { itemCoverCss, zoneSleeveCss } from '@/art/cover';
import { horizontalDrag } from '@/art/drag';
import { useVolumeControl } from '@/art/volume';
import { outsideLine } from '@/art/outside';
import { mainTitle } from '@/lib/title';
import { EmptyArtGlyph, PowerGlyph, SpeakerGlyph } from '@/art/glyphs';
import type { Channel } from '@/art/useCur';
import type { ApiGroup, ApiGroupResult, ApiZoneState } from '@/api/types';

/** How long a written group level stays on screen before the server's own reading takes over again. */
const SETTLE_MS = 700;

/** How long a word that asks twice — `everything off`, a `bring here` that stops music — waits. */
const ARMED_MS = 3200;

/** What the house says when it will not move a room, in terms of the equipment. */
const REFUSED: Record<string, 'mismatch' | 'fixedGroup' | 'speakerGroup' | 'leadsGroup' | 'nothingPlaying' | 'roomGone' | 'groupGone'> = {
  'protocol-mismatch': 'mismatch',
  'fixed-group': 'fixedGroup',
  'speaker-group': 'speakerGroup',
  'leads-group': 'leadsGroup',
  'nothing-playing': 'nothingPlaying',
  'zone-not-found': 'roomGone',
  'target-not-found': 'roomGone',
  'group-not-found': 'groupGone',
};

/** The house's refusal in words, or undefined for a reason it does not know. */
function refusal(code: string): string | undefined {
  const key = REFUSED[code];
  return key ? translate(`channels.refused.${key}`) : undefined;
}

// --- the level -----------------------------------------------------------------

/** A level as a line with a point on it; the pointer maths comes from `drag.ts`. */
function Level({ pct, active, onPointerDown }: { pct: string; active: boolean; onPointerDown: (event: React.PointerEvent) => void }) {
  return (
    <span className="cx-rk-rail" data-active={active || undefined} onPointerDown={onPointerDown} role="presentation">
      <span className="cx-rk-fill" style={{ '--pct': pct } as React.CSSProperties} />
      <span className="cx-rk-knob" style={{ '--pct': pct } as React.CSSProperties} />
    </span>
  );
}

// --- a music -------------------------------------------------------------------

/** What a music is called on this sheet: the record, else the source, else that nothing is on. */
function titleOf(music: ApiZoneState): string {
  const title = music.track?.title ? mainTitle(music.track.title) : '';
  return title || music.source?.name || (music.powerState.power === 'off' ? translate('channels.off') : translate('channels.nothingPlaying'));
}

function Music({ channel, small, word }: { channel: Channel; small?: boolean; word?: React.ReactNode }) {
  const api = useApi();
  const t = useT();
  const music = channel.music;
  const cover = channel.hasTrack ? zoneSleeveCss(api, music, small ? 120 : 160) : undefined;
  const off = music.powerState.power === 'off';
  const rooms = channel.members.length > 1 ? t('channels.rooms', { count: channel.members.length }) : '';
  const sub = [music.track?.artist, outsideLine(music), channel.hasTrack && !channel.playing ? t('channels.paused') : '', rooms]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="cx-rk-music" data-small={small || undefined}>
      <span className="cx-rk-cov" style={cover ? { backgroundImage: cover } : undefined} data-empty={!cover || undefined} aria-hidden="true">
        {!cover && (off ? <PowerGlyph size={16} /> : <SpeakerGlyph size={16} />)}
      </span>
      <span className="cx-rk-music-txt">
        <span className="cx-rk-title">{titleOf(music)}</span>
        {sub && <span className="cx-rk-sub">{sub}</span>}
      </span>
      {word ?? <span />}
    </div>
  );
}

/** A word on the right of a line that does something to the house. */
type Word = {
  label: string;
  onPress: () => void;
  /** What it will stop, said under the room's name: on hover on a desk, and on the first press in the hand. */
  then?: string | undefined;
};

// --- one room ------------------------------------------------------------------

function Room({
  zone,
  here,
  level,
  word,
  pending,
  armed,
  onSelect,
}: {
  zone: ApiZoneState;
  /** The room you stand in. */
  here: boolean;
  /** Its level is drawn: it plays your music. */
  level: boolean;
  word: Word | null;
  /** Asked for, not yet answered by the house. */
  pending: boolean;
  /** Its word was pressed once and waits for the second press. */
  armed: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  const control = useVolumeControl(zone);
  const off = zone.powerState.power === 'off';
  return (
    <div className="cx-rk-room" data-here={here || undefined} data-level={level || undefined} data-armed={armed || undefined}>
      <button type="button" className="cx-rk-room-name" onClick={onSelect} title={here ? zone.name : t('channels.goTo', { room: zone.name })}>
        <span className="cx-rk-room-txt">{zone.name}</span>
        {!level && off && <span className="cx-rk-off">{t('channels.roomOff')}</span>}
        {word?.then && <span className="cx-rk-then">{word.then}</span>}
      </button>
      {level && (
        <>
          <Level pct={control.pct} active={control.active} onPointerDown={control.onPointerDownH} />
          <span className="cx-rk-val">{control.value}</span>
        </>
      )}
      {word ? (
        <button type="button" className="cx-rk-act mono" data-pending={pending || undefined} disabled={pending} onClick={word.onPress}>
          {armed ? t('channels.sure') : word.label}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

// --- all of them together ------------------------------------------------------------

/**
 * The group's one level: the average of its rooms, set through the server, which moves every room by
 * the same amount and keeps how they stand to each other — a room at its stop gives what it could not
 * take to the others. The client did that sum itself before there was a group volume to ask for.
 */
function Together({ group, count }: { group: ApiGroup; count: number }) {
  const api = useApi();
  const t = useT();
  const [dragging, setDragging] = useState<number | null>(null);
  const [active, setActive] = useState(false);
  const settle = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(settle.current), []);

  const value = dragging ?? Math.round(group.volume);
  const onPointerDown = useMemo(
    () =>
      horizontalDrag(
        (fraction) => {
          const next = Math.round(fraction * 100);
          setDragging(next);
          void api.setGroupVolume(group.id, next).catch(() => undefined);
        },
        () => setActive(true),
        () => {
          setActive(false);
          clearTimeout(settle.current);
          settle.current = setTimeout(() => setDragging(null), SETTLE_MS);
        },
      ),
    [api, group.id],
  );

  return (
    <div className="cx-rk-room cx-rk-all" data-level>
      <span className="cx-rk-all-lbl mono">{count === 2 ? t('channels.both') : count === 3 ? t('channels.allThree') : t('channels.allN', { count })}</span>
      <Level pct={`${value}%`} active={active} onPointerDown={onPointerDown} />
      <span className="cx-rk-val">{value}</span>
      <span />
    </div>
  );
}

// --- alignment ------------------------------------------------------------------

function AlignRow({ zone }: { zone: ApiZoneState }) {
  const t = useT();
  const { delayMs, settable, failed, drag, commit } = useOutputDelay(zone);
  return (
    <li className="cx-align-row">
      <span className="cx-align-name">{zone.name}</span>
      <span className="cx-align-axis">
        <button
          type="button"
          className="cx-align-step mono"
          disabled={!settable || delayMs <= 0}
          aria-label={t('channels.align.less', { ms: DELAY_NUDGE_MS, room: zone.name })}
          onClick={() => commit(delayMs - DELAY_NUDGE_MS)}
        >
          −
        </button>
        <input
          type="range"
          className="cx-align-range"
          min={0}
          max={DELAY_MAX_MS}
          step={DELAY_NUDGE_MS}
          value={delayMs}
          disabled={!settable}
          style={{ '--fill': `${(delayMs / DELAY_MAX_MS) * 100}%` } as React.CSSProperties}
          onChange={(event) => drag(Number(event.target.value))}
          onPointerUp={(event) => commit(Number((event.target as HTMLInputElement).value))}
          onKeyUp={(event) => commit(Number((event.target as HTMLInputElement).value))}
          aria-label={t('channels.align.delayFor', { room: zone.name })}
        />
        <button
          type="button"
          className="cx-align-step mono"
          disabled={!settable || delayMs >= DELAY_MAX_MS}
          aria-label={t('channels.align.more', { ms: DELAY_NUDGE_MS, room: zone.name })}
          onClick={() => commit(delayMs + DELAY_NUDGE_MS)}
        >
          +
        </button>
        <span className="cx-align-value mono">{settable ? `${delayMs} ms` : t('channels.align.noClock')}</span>
      </span>
      {failed && <span className="cx-align-warn mono">{t('channels.align.failed')}</span>}
    </li>
  );
}

// --- the sheet ------------------------------------------------------------------

export function RoomsSheet({
  zones,
  channels,
  selectedId,
  localId,
  phone,
  onSelect,
}: {
  zones: ApiZoneState[];
  /** The house as music — see `channelsOf`. */
  channels: Channel[];
  selectedId: number | null;
  /** This browser as a room. It plays on its own: a tab is not something the house can group. */
  localId: number | null;
  phone: boolean;
  onSelect: (zoneId: number) => void;
}) {
  const api = useApi();
  const t = useT();
  const selected = zones.find((zone) => zone.id === selectedId) ?? null;
  const [notes, setNotes] = useState<string[]>([]);
  const { scenes, save, recall, forget } = useScenes();
  const [alignOpen, setAlignOpen] = useState(false);

  const mine = channels.find((channel) => channel.members.some((member) => member.id === selectedId)) ?? null;
  const group = mine?.group ?? null;
  /** Whether this room can be put with others at all: a browser tab plays on its own. */
  const canGroup = selected !== null && selected.id !== localId;

  /*
   * Rooms asked to move and not yet answered. The answer of `join` and `leave` is the room's group as it
   * now is, and the zones say the same a moment later, so a room is pending only for the round trip —
   * long enough on AirPlay that a word which did not dim would read as a press that missed.
   */
  const [pending, setPending] = useState<Set<number>>(new Set());
  const hold = (id: number, on: boolean): void =>
    setPending((was) => {
      const next = new Set(was);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });

  /* A word pressed once that waits for its second press: `everything off`, or a `bring here` in the hand
     that would stop other music. One at a time. */
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) {
      return undefined;
    }
    const timer = setTimeout(() => setArmed(null), ARMED_MS);
    return () => clearTimeout(timer);
  }, [armed]);

  /* Another room, another sheet. */
  useEffect(() => {
    setNotes([]);
    setArmed(null);
  }, [selectedId]);

  const nameOf = (id: number): string => zones.find((zone) => zone.id === id)?.name ?? String(id);
  const said = (result: ApiGroupResult): void => {
    setNotes(result.rejected.map((entry) => t('channels.note', { room: nameOf(entry.id), reason: refusal(entry.reason) ?? t('channels.wouldNotCome') })));
  };
  const refused = (id: number, error: unknown): void => {
    const code = error instanceof ApiError ? error.code : '';
    setNotes([t('channels.note', { room: nameOf(id), reason: refusal(code) ?? t('channels.didNotWork') })]);
  };

  /** Run one change to the house for room `id`, holding its word until the house has answered. */
  const move = (id: number, change: () => Promise<ApiGroupResult | void>): void => {
    setNotes([]);
    setArmed(null);
    hold(id, true);
    void change()
      .then((result) => result && said(result))
      .catch((error: unknown) => refused(id, error))
      .finally(() => hold(id, false));
  };

  /** `zone` comes to the music of the room you stand in; a room that is off is turned on by the same press. */
  const bring = (zone: ApiZoneState): void => {
    if (!selected) {
      return;
    }
    move(zone.id, async () => {
      const woke = zone.powerState.power === 'off';
      if (woke) {
        await api.setPower(zone.id, 'on');
      }
      try {
        const result = await api.join(zone.id, selected.id);
        /* Turned on for this and then refused: back to how it was found, not left on and silent. */
        if (woke && result.rejected.some((entry) => entry.id === zone.id)) {
          await api.setPower(zone.id, 'off');
        }
        return result;
      } catch (error) {
        if (woke) {
          await api.setPower(zone.id, 'off').catch(() => undefined);
        }
        throw error;
      }
    });
  };

  /** The room you stand in goes to `channel`'s music. */
  const join = (channel: Channel): void => {
    if (!selected) {
      return;
    }
    move(selected.id, async () => {
      if (selected.powerState.power === 'off') {
        await api.setPower(selected.id, 'on');
      }
      return api.join(selected.id, channel.music.id);
    });
  };

  const leave = (zone: ApiZoneState): void => move(zone.id, () => api.leave(zone.id));

  /** This room, on or off. In a group it leaves first, so the others play on. */
  const power = (): void => {
    if (!selected) {
      return;
    }
    const on = selected.powerState.power === 'off';
    move(selected.id, async () => {
      if (!on && group) {
        await api.leave(selected.id);
      }
      await api.setPower(selected.id, on ? 'on' : 'off');
    });
  };

  const awake = zones.filter((zone) =>
    zone.id === localId ? zone.state === 'playing' : zone.powerState.power !== 'off',
  );
  const everythingOff = (): void => {
    if (armed !== 'everything') {
      setArmed('everything');
      return;
    }
    setArmed(null);
    for (const zone of awake) {
      void (zone.id === localId ? api.pause(zone.id) : api.setPower(zone.id, 'off')).catch(() =>
        setNotes([t('channels.everythingFailed')]),
      );
    }
  };

  const music = mine?.music ?? selected;
  const saveScene = (): void => {
    if (!music) {
      return;
    }
    const suggestion = music.track?.title || music.source?.name || '';
    const name = window.prompt(t('channels.nameMoment'), suggestion);
    if (!name?.trim()) {
      return;
    }
    save(music, zones, name.trim());
  };

  /*
   * The words, by what kind of group a room is in. A group made in the speakers' own app is shown and not
   * touched; a Loxone fixed group keeps its own rooms; everything else is the house's to change.
   */
  const movable = (channel: Channel | null): boolean => !channel?.group || channel.group.kind === 'sonn';
  const mineTitle = mine?.hasTrack ? titleOf(mine.music) : '';

  /** `bring here` for a room of another music, or a quiet one; null where the room cannot come. */
  const bringWord = (zone: ApiZoneState, from: Channel): Word | null => {
    if (!canGroup || zone.id === localId || !movable(from)) {
      return null;
    }
    const key = `bring-${zone.id}`;
    const stops = from.hasTrack && from.playing ? titleOf(from.music) : '';
    const leaves = from.members.length > 1;
    const then = !stops
      ? undefined
      : mineTitle
        ? t(leaves ? 'channels.then.leavesPlays' : 'channels.then.stopsPlays', { stops, plays: mineTitle })
        : t(leaves ? 'channels.then.leaves' : 'channels.then.stops', { stops });
    return {
      label: t('channels.bringHere'),
      then,
      onPress: () => {
        /* In the hand there is no hover to read the consequence by, so the first press says it. */
        if (phone && then && armed !== key) {
          setArmed(key);
          return;
        }
        bring(zone);
      },
    };
  };

  const elsewhere = channels.filter((channel) => channel !== mine && channel.hasTrack);
  const quiet = channels
    .filter((channel) => channel !== mine && !channel.hasTrack)
    .flatMap((channel) => channel.members.map((zone) => ({ zone, channel })))
    .sort((a, b) => Number(a.zone.id === localId) - Number(b.zone.id === localId));

  /* The head of your music: dissolve a group, else this room's power. */
  let headWord: React.ReactNode = null;
  if (group && group.kind === 'sonn') {
    headWord = (
      <button type="button" className="cx-rk-word mono" onClick={() => move(selected?.id ?? -1, () => api.splitGroup(group.id))}>
        {t('channels.splitUp')}
      </button>
    );
  } else if (group) {
    headWord = <span className="cx-rk-word mono" data-quiet>{group.kind === 'fixed' ? t('channels.fixedInLoxone') : t('channels.speakersApp')}</span>;
  } else if (selected && selected.id !== localId) {
    headWord = (
      <button type="button" className="cx-rk-word mono" onClick={power}>
        <PowerGlyph size={12} />
        {selected.powerState.power === 'off' ? t('channels.turnOn') : t('channels.turnOff')}
      </button>
    );
  }

  return (
    <div className="cx-rk" data-phone={phone || undefined}>
      {mine && selected && (
        <>
          <div className="cx-rk-head">
            <span className="cx-sec-lbl mono">{t('channels.thisMusic')}</span>
            <span className="cx-sec-rule" />
            {headWord}
          </div>
          <Music channel={mine} />
          <div className="cx-rk-rooms">
            {group && mine.members.length > 1 && <Together group={group} count={mine.members.length} />}
            {/* The room you stand in first, then the others in the house's order. */}
            {[selected, ...mine.members.filter((member) => member.id !== selected.id)].map((zone) => {
              const here = zone.id === selected.id;
              const word: Word | null =
                group && movable(mine)
                  ? { label: here ? t('channels.leave') : t('channels.takeOut'), onPress: () => leave(zone) }
                  : null;
              return (
                <Room
                  key={zone.id}
                  zone={zone}
                  here={here}
                  level
                  word={word}
                  pending={pending.has(zone.id)}
                  armed={false}
                  onSelect={() => onSelect(zone.id)}
                />
              );
            })}
          </div>
        </>
      )}

      {elsewhere.length > 0 && (
        <>
          <div className="cx-rk-head">
            <span className="cx-sec-lbl mono">{mine ? t('channels.elsewhere') : t('channels.playing')}</span>
            <span className="cx-sec-rule" />
          </div>
          {elsewhere.map((channel) => {
            /* A speaker's own source (a game console, its TV input) is that speaker's; nothing joins it. */
            const joinable =
              canGroup &&
              channel.group?.kind !== 'speaker' &&
              !outsideLine(channel.music) &&
              !channel.members.some((member) => member.id === localId);
            return (
              <div className="cx-rk-block" key={channel.key}>
                <Music
                  channel={channel}
                  small
                  word={
                    joinable ? (
                      <button
                        type="button"
                        className="cx-rk-act mono"
                        data-pending={(selected && pending.has(selected.id)) || undefined}
                        onClick={() => join(channel)}
                        title={selected ? t('channels.joinTitle', { title: titleOf(channel.music), room: selected.name }) : t('channels.joinTitleHere', { title: titleOf(channel.music) })}
                      >
                        {t('channels.join')}
                      </button>
                    ) : undefined
                  }
                />
                <div className="cx-rk-rooms">
                  {channel.members.map((zone) => (
                    <Room
                      key={zone.id}
                      zone={zone}
                      here={false}
                      level={false}
                      word={bringWord(zone, channel)}
                      pending={pending.has(zone.id)}
                      armed={armed === `bring-${zone.id}`}
                      onSelect={() => onSelect(zone.id)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}

      {quiet.length > 0 && (
        <>
          <div className="cx-rk-head">
            <span className="cx-sec-lbl mono">{t('channels.quiet')}</span>
            <span className="cx-sec-rule" />
          </div>
          <div className="cx-rk-rooms" data-quiet>
            {quiet.map(({ zone, channel }) => (
              <Room
                key={zone.id}
                zone={zone}
                here={false}
                level={false}
                word={bringWord(zone, channel)}
                pending={pending.has(zone.id)}
                armed={false}
                onSelect={() => onSelect(zone.id)}
              />
            ))}
          </div>
        </>
      )}

      {(awake.length > 0 || sceneable(music)) && (
        <div className="cx-rk-foot">
          {awake.length > 0 ? (
            <button type="button" className="cx-rk-word mono" data-armed={armed === 'everything' || undefined} onClick={everythingOff}>
              {armed === 'everything' ? t('channels.pressAgain') : t('channels.everythingOff')}
            </button>
          ) : (
            <span />
          )}
          {sceneable(music) && armed !== 'everything' && (
            <button type="button" className="cx-rk-word mono" onClick={saveScene}>
              {t('channels.saveMoment')}
            </button>
          )}
        </div>
      )}

      {/* A refusal is information, not an error state: it says why the house cannot do what was
          asked, in terms of the equipment. */}
      {notes.length > 0 && (
        <p className="cx-rooms-note">
          {notes.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
      )}

      {((mine && mine.members.length > 1) || scenes.length > 0) && (
        <div className="cx-rk-more">
          {/*
           * Alignment, for a group: one row per room with the output delay. Behind a word, because it
           * is the one thing here you set once and then leave alone.
           */}
          {mine && mine.members.length > 1 && (
            <div>
              <div className="cx-hsec-head cx-desk-head">
                <span className="cx-hsec-lbl mono">{t('channels.align.title')}</span>
                <span className="cx-hsec-rule" />
                <button type="button" className="cx-hsec-right mono cx-desk-toggle" onClick={() => setAlignOpen((open) => !open)}>
                  {alignOpen ? t('channels.hide') : t('channels.show')}
                </button>
              </div>
              {alignOpen && (
                <>
                  <ul className="cx-align">
                    {mine.members.map((member) => (
                      <AlignRow key={member.id} zone={member} />
                    ))}
                  </ul>
                  <p className="cx-align-note">
                    {t('channels.align.note')}
                  </p>
                </>
              )}
            </div>
          )}

          {scenes.length > 0 && (
            <div>
              <div className="cx-hsec-head cx-desk-head">
                <span className="cx-hsec-lbl mono">{t('channels.scenes')}</span>
                <span className="cx-hsec-rule" />
              </div>
              <div className="cx-desk-scenes">
                {scenes.map((scene) => {
                  const cover = itemCoverCss(scene.coverUrl);
                  return (
                    <div className="cx-desk-scene" key={scene.id}>
                      <button
                        type="button"
                        className="cx-desk-scene-hit"
                        onClick={() =>
                          void recall(scene).catch(() => setNotes([t('channels.sceneFailed')]))
                        }
                        title={t('channels.playScene', { name: scene.name })}
                      >
                        <span className="cx-desk-scene-art" style={{ backgroundImage: cover }} data-empty={!cover || undefined}>
                          {!cover && <EmptyArtGlyph size={13} />}
                        </span>
                        <span className="cx-desk-scene-txt">
                          <span className="cx-desk-scene-name mono">{scene.name}</span>
                          <span className="cx-desk-scene-sub">
                            {[scene.what, scene.rooms.map((room) => room.name).join(' + ')].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </button>
                      <button type="button" className="cx-desk-word mono" onClick={() => forget(scene.id)}>
                        {t('channels.forget')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
