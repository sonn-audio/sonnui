/**
 * The art player's glyphs.
 *
 * A second, smaller set alongside `components/Icon` on purpose. The technical player's icons are
 * filled 24px shapes that read at 14px in a dense rail; these are 1.8px strokes at 18–25px, drawn
 * to sit in a lot of black space beside a 90px title. Sharing one set would mean one of the two
 * looked borrowed — and the transport glyphs in particular are the most-looked-at shapes in either
 * face, so they are worth drawing twice.
 *
 * All of them inherit `currentColor` and take their size from the `size` prop rather than from CSS,
 * because in this face a glyph's size is a composition decision made where it is placed (a 60px play
 * button on a phone, 64px on a desk, 44px in the mini bar) rather than a global.
 */

/*
 * `| undefined` is written out because this project builds with `exactOptionalPropertyTypes`:
 * "may be omitted" and "may be passed as undefined" are different types under that flag, and these
 * props are forwarded straight through to the wrapper, which means both.
 */
type GlyphProps = { size?: number | undefined; className?: string | undefined };

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Svg({ size = 20, className, children }: GlyphProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function PlayGlyph({ size = 22, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M8 5v14l11-7z" fill="currentColor" />
    </Svg>
  );
}

export function PauseGlyph({ size = 22, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="7" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" />
      <rect x="13.4" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" />
    </Svg>
  );
}

const CONTROLS = {
  previous: 'M29 11 17 24l12 13',
  next: 'm19 11 12 13-12 13',
  /* On the phone's player, where the bare one is also what closes it: with the edge of the song it goes to. */
  previousSong: 'M32 11 20 24l12 13M14 11v26',
  nextSong: 'm16 11 12 13-12 13M34 11v26',
  play: 'M14 7.5v33L39 24z',
  pause: 'M16.5 7v34M31.5 7v34',
};

/** Back, play, pause and on: in the line the mark's own roof is drawn in, one drawing on a phone and a desk. */
export function ControlGlyph({ kind }: { kind: keyof typeof CONTROLS }) {
  return (
    <svg className="cx-control" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d={CONTROLS[kind]} />
    </svg>
  );
}

export function ShuffleGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M16 3h5v5M21 3l-7 7M16 21h5v-5M21 21 3 3M4 21l5-5" />
    </Svg>
  );
}

export function RepeatGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" />
    </Svg>
  );
}

export function HeartGlyph({ size = 18, filled = false, className }: GlyphProps & { filled?: boolean }) {
  return (
    <Svg size={size} className={className}>
      <path
        {...stroke}
        fill={filled ? 'currentColor' : 'none'}
        strokeWidth={1.9}
        d="M12 20.5S4 15.6 2.4 11C1.2 7.4 3.4 4.5 6.7 4.5c2.3 0 4.1 1.2 5.3 3.2 1.2-2 3-3.2 5.3-3.2 3.3 0 5.5 2.9 4.3 6.5C20 15.6 12 20.5 12 20.5z"
      />
    </Svg>
  );
}

export function SpeakerGlyph({ size = 16, waves = false, className }: GlyphProps & { waves?: boolean }) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M11 5 6 9H2v6h4l5 4z" />
      {waves && <path {...stroke} d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14" />}
    </Svg>
  );
}

/** A speaker to put beside this one: the rooms, and who plays along. */
export function AddRoomGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} x="3" y="3" width="11" height="18" rx="1.5" />
      <circle {...stroke} cx="8.5" cy="14.5" r="3" />
      <path {...stroke} d="M8.5 7h.01M20 9v6M17 12h6" />
    </Svg>
  );
}

export function GripGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M8 8h8" />
      <path {...stroke} d="M8 12h8" />
      <path {...stroke} d="M8 16h8" />
    </Svg>
  );
}

export function PlusGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M12 5v14" />
      <path {...stroke} d="M5 12h14" />
    </Svg>
  );
}

export function PowerGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M12 3v8" />
      <path {...stroke} d="M6.3 6.3a8 8 0 1 0 11.4 0" />
    </Svg>
  );
}

/** A way in for televisions and receivers (DLNA): a screen, with the music coming to it. */
export function ScreenGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} strokeWidth={1.5} x="3" y="5" width="18" height="12" rx="1.5" />
      <path {...stroke} strokeWidth={1.5} d="M9 21h6" />
      <path {...stroke} strokeWidth={1.5} d="M7 14a3 3 0 0 1 3-3M7 11a6 6 0 0 1 6-3" />
    </Svg>
  );
}

/** Radio: a mast, sending. */
export function RadioGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle {...stroke} strokeWidth={1.5} cx="12" cy="12" r="2" />
      <path {...stroke} strokeWidth={1.5} d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.6 4.9a10 10 0 0 0 0 14.2M19.4 4.9a10 10 0 0 1 0 14.2" />
    </Svg>
  );
}

/** A line-in: a record on a turntable, its arm resting on it. */
export function LineInGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle {...stroke} strokeWidth={1.5} cx="11" cy="13" r="7" />
      <circle {...stroke} strokeWidth={1.5} cx="11" cy="13" r="1.5" />
      <path {...stroke} strokeWidth={1.5} d="M20 4v7.5l-3.5 3.5" />
    </Svg>
  );
}

/** Music in a folder: a share on the network, or the music folder as a drive. */
export function FolderGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} strokeWidth={1.5} d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Svg>
  );
}

/*
 * How a house's rooms are set up (`Configure`): none, by hand, by the Miniserver, or by Home
 * Assistant. The first two are adminui's; the others are Loxone's own mark, its four corners, and
 * Home Assistant's, in one colour as every mark here.
 */
export function NoneGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle {...stroke} strokeWidth={1.5} cx="12" cy="12" r="8.5" />
      <path {...stroke} strokeWidth={1.5} d="M6 18 18 6" />
    </Svg>
  );
}

export function LoudspeakerGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} strokeWidth={1.5} x="5.5" y="2.5" width="13" height="19" rx="2.5" />
      <circle {...stroke} strokeWidth={1.5} cx="12" cy="14.5" r="3.4" />
      <circle {...stroke} strokeWidth={1.5} cx="12" cy="7" r="1.2" />
    </Svg>
  );
}

/** A player of one's own, as the admin UI drew it: waves over a speaker's foot. */
export function PlayerGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} strokeWidth={1.5} d="M5 12.5a7 7 0 0 1 14 0" />
      <path {...stroke} strokeWidth={1.5} d="M8.5 12.5a3.5 3.5 0 0 1 7 0" />
      <path {...stroke} strokeWidth={1.5} d="M12 15l4.5 5h-9z" />
    </Svg>
  );
}

/** MQTT: one point publishing, in the arcs every broker diagram draws. */
export function MqttGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="5.5" cy="18.5" r="1.6" fill="currentColor" />
      <path {...stroke} strokeWidth={1.5} d="M4 12.5a7.5 7.5 0 0 1 7.5 7.5" />
      <path {...stroke} strokeWidth={1.5} d="M4 7a13 13 0 0 1 13 13" opacity="0.75" />
      <path {...stroke} strokeWidth={1.5} d="M4 2a18 18 0 0 1 18 18" opacity="0.5" />
    </Svg>
  );
}

/** Play, drawn as an outline: a web app that plays. */
export function PlayOutlineGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} strokeWidth={1.5} d="M7 4.5v15L19 12z" />
    </Svg>
  );
}

export function LoxoneGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        d="M10.4 4.6H9A4.4 4.4 0 0 0 4.6 9v1.4M13.6 4.6H15A4.4 4.4 0 0 1 19.4 9v1.4M10.4 19.4H9A4.4 4.4 0 0 1 4.6 15v-1.4M13.6 19.4H15a4.4 4.4 0 0 0 4.4-4.4v-1.4"
      />
    </Svg>
  );
}

export function HomeAssistantGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path
        fill="currentColor"
        d="M21.8,13H20V21H13V17.67L15.79,14.88L16.5,15C17.66,15 18.6,14.06 18.6,12.9C18.6,11.74 17.66,10.8 16.5,10.8A2.1,2.1 0 0,0 14.4,12.9L14.5,13.61L13,15.13V9.65C13.66,9.29 14.1,8.6 14.1,7.8A2.1,2.1 0 0,0 12,5.7A2.1,2.1 0 0,0 9.9,7.8C9.9,8.6 10.34,9.29 11,9.65V15.13L9.5,13.61L9.6,12.9A2.1,2.1 0 0,0 7.5,10.8A2.1,2.1 0 0,0 5.4,12.9A2.1,2.1 0 0,0 7.5,15L8.21,14.88L11,17.67V21H4V13H2.25C1.83,13 1.42,13 1.42,12.79C1.43,12.57 1.85,12.15 2.28,11.72L11,3C11.33,2.67 11.67,2.33 12,2.33C12.33,2.33 12.67,2.67 13,3L17,7V6H19V9L21.78,11.78C22.18,12.18 22.59,12.59 22.6,12.8C22.6,13 22.2,13 21.8,13M7.5,12A0.9,0.9 0 0,1 8.4,12.9A0.9,0.9 0 0,1 7.5,13.8A0.9,0.9 0 0,1 6.6,12.9A0.9,0.9 0 0,1 7.5,12M16.5,12C17,12 17.4,12.4 17.4,12.9C17.4,13.4 17,13.8 16.5,13.8A0.9,0.9 0 0,1 15.6,12.9A0.9,0.9 0 0,1 16.5,12M12,6.9C12.5,6.9 12.9,7.3 12.9,7.8C12.9,8.3 12.5,8.7 12,8.7C11.5,8.7 11.1,8.3 11.1,7.8C11.1,7.3 11.5,6.9 12,6.9Z"
      />
    </Svg>
  );
}

/*
 * Ways music reaches a room, and ways a room reaches its speaker: the marks people know them by,
 * in one colour, so they stand in a line with the glyphs above and take the tone they are given.
 */

export function ChevronGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function BackGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M15 6l-6 6 6 6" />
    </Svg>
  );
}

/** The same stroke the other way: "this row goes somewhere". */
export function ForwardGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M9 6l6 6-6 6" />
    </Svg>
  );
}

export function CloseGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

export function SearchGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle {...stroke} cx="11" cy="11" r="6.5" />
      <path {...stroke} d="M16 16l4.5 4.5" />
    </Svg>
  );
}

export function HomeGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M4 11.5 12 5l8 6.5M6.5 10.5V19h11v-8.5" />
    </Svg>
  );
}

export function GridGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} x="4" y="4" width="6.5" height="6.5" rx="1.4" />
      <rect {...stroke} x="13.5" y="4" width="6.5" height="6.5" rx="1.4" />
      <rect {...stroke} x="4" y="13.5" width="6.5" height="6.5" rx="1.4" />
      <rect {...stroke} x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4" />
    </Svg>
  );
}

export function RoomsGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} x="4" y="7" width="6" height="12" rx="1.4" />
      <rect {...stroke} x="14" y="7" width="6" height="12" rx="1.4" />
      <path {...stroke} d="M4 7l3-3 3 3M14 7l3-3 3 3" />
    </Svg>
  );
}

export function MoreGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="6" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="18" cy="12" r="1.6" fill="currentColor" />
    </Svg>
  );
}

export function QueueGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M4 7h11M4 12h11M4 17h7" />
      <circle {...stroke} cx="17.5" cy="16" r="2.5" />
      <path {...stroke} d="M20 16V8" />
    </Svg>
  );
}

/** The empty-artwork mark: a record in its sleeve, drawn rather than a grey box. */
/**
 * Two faders, one up and one down — the handle that opens the rooms dock.
 *
 * Deliberately not a chevron. A chevron says "there is more of this list"; the dock does not hold more
 * rooms when it opens, it holds their *levels*, and drawing what is behind the handle is the whole
 * reason a handle can be 20px and still be understood.
 */
export function FadersGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M8.5 4v16M15.5 4v16" />
      <circle {...stroke} cx="8.5" cy="9" r="2.4" fill="currentColor" stroke="none" />
      <circle {...stroke} cx="15.5" cy="15" r="2.4" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function EmptyArtGlyph({ size = 44, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} x="5" y="2" width="14" height="20" rx="3" />
      <circle {...stroke} cx="12" cy="15" r="3.2" />
      <circle cx="12" cy="7" r="1" fill="currentColor" />
    </Svg>
  );
}

/**
 * Three bars, moving: *this* is the one you are hearing.
 *
 * Not an SVG, and not a `size` prop either — it is the one glyph in this file whose whole content is
 * movement, and three `<i>`s the stylesheet can animate on their own delays cost less than a `<path>`
 * with three `<animate>` children. It marks the playing row in a queue and in a track listing, where the
 * alternative was a filled play triangle: a triangle says *press me to start*, which is exactly wrong for
 * the row that is already sounding.
 *
 * `data-still` for a paused room — the mark stays, because that row is still the one you are on, but a
 * paused player must not be drawn with the audio moving.
 */
export function Bars({
  still = false,
  className = 'cx-bars',
}: {
  still?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <span className={className} data-still={still || undefined} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/**
 * A BeoSound 9000 lying down: its case on the ribbed bar, the discs from the left, and the carriage that stands over
 * one of them. The carriage is a lit plate over the disc that plays, and a line like the rest while
 * nothing does; where it stands is not always known, and then it is parked at the last.
 */
export function ChangerGlyph({ discs, disc, lit = false }: { discs: number; disc: number | null; lit?: boolean }) {
  const wide = discs * 7.5 + 7;
  const under = disc ?? discs;
  const at = (number: number): number => number * 7.5 - 0.25;
  return (
    <svg className="cx-changer-mark" viewBox={`0 0 ${wide} 20.5`} style={{ aspectRatio: `${wide} / 20.5` }} aria-hidden="true">
      <path d={`M2.5 16.25H.5V.5H${wide - 0.5}V16.25H${wide - 2.5}M2.5 12.5H${wide - 2.5}V20H2.5ZM2.5 16.25H${wide - 2.5}`} />
      {Array.from({ length: discs }, (_, index) => index + 1 !== under && <circle key={index} cx={at(index + 1)} cy={6.5} r={2.9} />)}
      {lit ? (
        <path data-on fillRule="evenodd" d={`M${at(under) - 3.4} 12.5V6.5a3.4 3.4 0 0 1 6.8 0V12.5ZM${at(under) - 1.9} 6.5a1.9 1.9 0 0 0 3.8 0a1.9 1.9 0 0 0-3.8 0Z`} />
      ) : (
        <path d={`M${at(under) - 2.9} 12.5V6.5a2.9 2.9 0 0 1 5.8 0V12.5`} />
      )}
    </svg>
  );
}
