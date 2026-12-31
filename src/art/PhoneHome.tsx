/**
 * Home on a phone: the house, and what to put on in it.
 *
 * The desk's Home is one screen that never scrolls; it hangs on a wall and is read from across a
 * room. This one is held, and a page in the hand is pushed along with the thumb. So it is not that
 * page made narrow. What plays comes first and large, each music once with its rooms and a pause of
 * its own; the rooms with nothing playing stand two abreast under it, all of them, small; and what
 * the house would want to hear now is a row of sleeves to push along sideways, large enough to know
 * by their picture.
 */
import type { ReactNode } from 'react';

import { zoneSleeveCss } from '@/art/cover';
import { ControlGlyph } from '@/art/glyphs';
import { RoomsFrom } from '@/art/RoomsFrom';
import { greeting, partOfDay } from '@/art/Stage';
import { UnheardLines } from '@/art/Unheard';
import { houseTally, isLit, lengthOf, type HouseRoom } from '@/art/useCur';
import { locale, useT } from '@/i18n';
import { mainTitle } from '@/lib/title';
import { InstallHint } from '@/shell/InstallHint';
import { useApi } from '@/state/ServerContext';

/** Something to put on: a sleeve, its name, who, and why it is there. */
type Pick = { key: string; title: string; sub?: string; why?: string; cover: string | undefined; play: () => void };

export function PhoneHome({
  rooms,
  currentId,
  forNow,
  heldRoom,
  scenes,
  onOpen,
}: {
  rooms: HouseRoom[];
  currentId: number | null;
  /** What the house would want to hear now, each with why. */
  forNow: Pick[];
  /** The room a record would start in. */
  heldRoom?: string | undefined;
  /** Saved moments: a scene brings its own rooms and volumes, so it belongs to the house. */
  scenes: Pick[];
  /** Stands you in a room, on its record or on what it keeps. */
  onOpen: (room: HouseRoom) => void;
}) {
  const t = useT();
  const on = rooms.filter((room) => room.playing && room.hasTrack);
  const rest = rooms.filter((room) => !on.includes(room));
  /* A group is one music, whichever of its rooms you come in by: the one you are in, if it is one of them. */
  const music = [...new Set(on.map((room) => room.key))].map((key) => on.filter((room) => room.key === key));

  return (
    <div className="cx-welcome">
      <span className="cx-welcome-date mono">{todayLabel()}</span>
      <h1 className="disp cx-welcome-greet">{t('artApp.welcome.greeting', { greeting: greeting() })}</h1>

      <section className="cx-hsec">
        <Head mark={<RoomsFrom />} label={t('artApp.welcome.house')} right={houseTally(rooms)} />
        <UnheardLines zone={rooms.find(({ room }) => room.id === currentId)?.room ?? null} />
        {music.map((together) => (
          <Playing key={together[0]!.key} together={together} currentId={currentId} onOpen={onOpen} />
        ))}
        <div className="cx-hrooms">
          {rest.map((room) => {
            const lit = isLit(room);
            return (
              <button
                type="button"
                className="cx-hroom"
                key={room.room.id}
                data-current={room.room.id === currentId || undefined}
                data-quiet={!lit || undefined}
                onClick={() => onOpen(room)}
              >
                <Sleeve room={room} lit={lit} />
                <span className="cx-hroom-txt">
                  <span className="cx-hroom-name">{room.room.name}</span>
                  <span className="cx-hroom-track">
                    {lit ? mainTitle(room.music.track?.title ?? '') : t(room.room.powerState?.power === 'off' ? 'artApp.welcome.off' : 'artApp.welcome.quiet')}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <Shelf label={t(`forNow.for.${partOfDay()}`)} right={heldRoom && t('house.playsIn', { room: heldRoom })} items={forNow} />
      <Shelf label={t('artApp.welcome.setScene')} items={scenes} />

      {/* Once, quietly, at the foot of the screen the app opens onto. See `InstallHint`. */}
      <InstallHint />
    </div>
  );
}

function Sleeve({ room, lit, size = 160 }: { room: HouseRoom; lit: boolean; size?: number }) {
  const api = useApi();
  return <span className="cx-hroom-cov" style={{ backgroundImage: lit ? zoneSleeveCss(api, room.music, size) : undefined }} aria-hidden="true" />;
}

/** One music that plays, with the rooms it plays in; how far along it is runs on the rule under it. */
function Playing({ together, currentId, onOpen }: { together: HouseRoom[]; currentId: number | null; onOpen: (room: HouseRoom) => void }) {
  const api = useApi();
  const t = useT();
  const room = together.find((one) => one.room.id === currentId) ?? together[0]!;
  const { music } = room;
  const track = music.track;
  return (
    <div className="cx-hplay">
      <button type="button" className="cx-hplay-go" onClick={() => onOpen(room)}>
        <Sleeve room={room} lit size={320} />
        <span className="cx-hroom-txt">
          <span className="cx-hplay-rooms mono">{together.map((one) => one.room.name).join(' + ')}</span>
          <span className="disp cx-hplay-title">{mainTitle(track?.title ?? '')}</span>
          <span className="cx-hroom-track">{track?.artist || music.source?.name}</span>
        </span>
      </button>
      <button type="button" className="cx-hplay-pause" aria-label={t('stage.transport.pause')} onClick={() => void api.pause(music.id)}>
        <ControlGlyph kind="pause" />
      </button>
      {lengthOf(music) > 0 && (
        <span className="cx-hplay-prog" aria-hidden="true">
          <i style={{ width: `${Math.min(100, (music.position / lengthOf(music)) * 100)}%` }} />
        </span>
      )}
    </div>
  );
}

/** Things to put on, in a row past the page's edge: the one it cuts says there are more. */
function Shelf({ label, right, items }: { label: string; right?: string | undefined; items: Pick[] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <section className="cx-hsec">
      <Head label={label} right={right} />
      <div className="cx-pick">
        {items.map((item) => (
          <button type="button" className="cx-pick-item" key={item.key} onClick={item.play}>
            <span className="cx-pick-cov" style={{ backgroundImage: item.cover }}>
              {!item.cover && !item.why && <span className="cx-crate-label mono">{item.title}</span>}
            </span>
            {(item.cover || item.why) && <span className="cx-pick-title">{item.title}</span>}
            {item.sub && <span className="cx-pick-sub">{item.sub}</span>}
            {item.why && <span className="cx-pick-why mono">{item.why}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A section's head: the label, a hairline running out to the right, and one optional fact. */
function Head({ label, mark, right }: { label: string; mark?: ReactNode; right?: string | undefined }) {
  return (
    <div className="cx-hsec-head">
      {mark}
      <span className="cx-hsec-lbl mono">{label}</span>
      <span className="cx-hsec-rule" aria-hidden="true" />
      {right && <span className="cx-hsec-right mono">{right}</span>}
    </div>
  );
}

/** `Thursday 10 September` — the day, the way it is said, not the way it is stored. */
function todayLabel(now = new Date()): string {
  return now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

