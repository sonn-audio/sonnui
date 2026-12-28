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

export function PrevGlyph({ size = 24, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M18 5v14l-11-7z" fill="currentColor" />
      <rect x="5" y="5" width="2.4" height="14" rx="1.1" fill="currentColor" />
    </Svg>
  );
}

export function NextGlyph({ size = 24, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M6 5v14l11-7z" fill="currentColor" />
      <rect x="16.6" y="5" width="2.4" height="14" rx="1.1" fill="currentColor" />
    </Svg>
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
        d="M12 21s-7.5-4.6-10-9.5C.5 8 2.5 5 6 5c2 0 3.2 1.1 4 2.3C10.8 6.1 12 5 14 5c3.5 0 5.5 3 4 6.5C19.5 16.4 12 21 12 21z"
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

/** How a thing is set up: a room's, in configure. */
export function GearGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <circle {...stroke} strokeWidth={1.5} cx="12" cy="12" r="3" />
      <path
        {...stroke}
        strokeWidth={1.5}
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
      />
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
 * How a house's rooms are set up (`Configure`): none, by hand, or by the Miniserver. The first two
 * are adminui's; the third is Loxone's own mark, its four corners, in one colour as every mark here.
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

/** A web interface: a screen on its foot. */
export function MonitorGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <rect {...stroke} strokeWidth={1.5} x="2.5" y="3.5" width="19" height="13" rx="2" />
      <path {...stroke} strokeWidth={1.5} d="M8 21h8M12 16.5V21" />
    </Svg>
  );
}

/** A package: the server's add-ons. */
export function PackageGlyph({ size = 18, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} strokeWidth={1.5} d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z" />
      <path {...stroke} strokeWidth={1.5} d="M3.3 7 12 12l8.7-5M12 22V12" />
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

/*
 * Ways music reaches a room, and ways a room reaches its speaker: the marks people know them by,
 * in one colour, so they stand in a line with the glyphs above and take the tone they are given.
 */

export function AirPlayGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M7 17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
      <path fill="currentColor" d="M12 14.2l4.6 5.8H7.4z" />
    </Svg>
  );
}

/** Sendspin's mark, in one colour: a Sendspin player that is not a Sonn Client. */
export function SendspinGlyph({ size = 16, className }: GlyphProps) {
  return (
    <svg width={size} height={size} viewBox="0 -10.5 115 115" className={className} aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <path d="M43.185 56.5889C42.5167 57.2572 41.4317 57.2138 40.7981 56.5107C35.1738 50.2875 32.1012 42.311 32.1012 33.8658C32.1012 24.8391 35.6164 16.3419 42.0046 9.96241C54.7722 -2.80518 75.2906 -3.20444 88.5442 8.75596C89.2473 9.38957 89.2907 10.4832 88.6223 11.1515L85.5324 14.2414C84.9249 14.849 83.9441 14.8924 83.3105 14.3195C76.0804 7.87065 65.8472 5.82228 55.9092 9.5458C55.8571 9.56316 55.7964 9.58919 55.7443 9.61523C45.5979 14.2414 39.7305 23.6066 39.7305 33.8658C39.7305 40.3495 42.074 46.4772 46.353 51.2683C46.9259 51.9106 46.8825 52.8827 46.2749 53.4903L43.185 56.5802V56.5889Z" />
        <path d="M51.5868 45.6526C47.438 40.6272 46.1534 33.7269 48.601 27.009C48.6271 26.9482 48.6531 26.8788 48.6791 26.818C54.1646 14.5278 68.6507 12.1062 77.6948 19.5532C78.4412 20.1695 78.4846 21.2978 77.8076 21.9748L74.7004 25.0821C74.1188 25.6636 73.1988 25.707 72.5392 25.2036C68.2688 21.9314 62.1064 22.2526 58.2006 26.1584C56.1435 28.2154 55.0065 30.9582 55.0065 33.8745C55.0065 36.2961 55.7963 38.6048 57.2458 40.497C57.7492 41.1566 57.7145 42.0766 57.1243 42.6668L54.0257 45.7654C53.34 46.4511 52.2117 46.399 51.5955 45.6526H51.5868Z" />
        <path d="M11.7651 88.0088C11.0968 88.6771 10.0031 88.6337 9.36953 87.9307C3.58029 81.5165 0.690002 73.4011 0.690002 65.2944C0.690002 57.1877 3.58029 49.0724 9.36953 42.6582C10.0031 41.9552 11.0968 41.9118 11.7651 42.5801L13.2753 44.0903L14.855 45.67C15.4626 46.2776 15.506 47.2497 14.9331 47.892C10.5239 52.8393 8.31931 59.0712 8.31931 65.3031C8.31931 71.535 10.5239 77.7669 14.9331 82.7143C15.506 83.3565 15.4539 84.3286 14.855 84.9362L13.2753 86.5159L11.7651 88.0261V88.0088Z" />
        <path d="M22.5885 77.1854C21.9115 77.8624 20.7831 77.8277 20.1756 77.0899C17.4328 73.7743 15.9399 69.6516 15.9399 65.2944C15.9399 60.9373 17.4328 56.8145 20.1756 53.499C20.7831 52.7612 21.9115 52.7265 22.5885 53.4035L25.6957 56.5107C26.2859 57.101 26.3207 58.021 25.8172 58.6806C24.3678 60.5728 23.5779 62.8815 23.5779 65.3031C23.5779 67.7247 24.3678 70.0335 25.8172 71.9256C26.3207 72.5852 26.2859 73.5053 25.6957 74.0955L22.5885 77.2028V77.1854Z" />
        <path d="M106.242 50.5305C105.608 51.2336 104.515 51.277 103.846 50.6086L102.336 49.0984L100.756 47.5187C100.149 46.9112 100.105 45.9391 100.678 45.2968C105.087 40.3494 107.292 34.1175 107.292 27.8856C107.292 21.6537 105.087 15.4218 100.678 10.4745C100.105 9.8322 100.157 8.8601 100.756 8.25253L102.336 6.67285L103.846 5.16261C104.515 4.49429 105.608 4.53769 106.242 5.24073C112.031 11.6549 114.921 19.7616 114.921 27.8769C114.921 35.9923 112.031 44.099 106.242 50.5132V50.5305Z" />
        <path d="M93.0315 39.7853L89.9243 36.678C89.334 36.0878 89.2993 35.1678 89.8027 34.5081C91.2522 32.616 92.0421 30.3072 92.0421 27.8856C92.0421 25.464 91.2522 23.1553 89.8027 21.2632C89.2993 20.6035 89.334 19.6835 89.9243 19.0933L93.0315 15.986C93.7085 15.309 94.8369 15.3437 95.4444 16.0815C98.1872 19.3971 99.6801 23.5198 99.6801 27.877C99.6801 32.2341 98.1872 36.3569 95.4444 39.6724C94.8369 40.4102 93.7085 40.4449 93.0315 39.7679V39.7853Z" />
        <path d="M49.712 93.1036C41.5966 93.1036 33.49 90.2134 27.0758 84.4241C26.3727 83.7905 26.3293 82.6969 26.9977 82.0286L30.0876 78.9386C30.6951 78.3311 31.6673 78.2877 32.3095 78.8605C42.5774 88.0088 58.3829 87.6703 68.2254 77.819C78.068 67.9764 78.4152 52.171 69.267 41.9031C68.6941 41.2608 68.7462 40.2887 69.3451 39.6811L72.435 36.5912C73.1033 35.9229 74.197 35.9663 74.8306 36.6693C86.791 49.923 86.3917 70.4501 73.6241 83.2177C67.0364 89.8054 58.3742 93.1036 49.7207 93.1036H49.712Z" />
        <path d="M49.712 77.8449C45.5198 77.8449 41.3363 76.4388 37.9252 73.6267C37.1874 73.0191 37.144 71.8908 37.821 71.2138L40.9283 68.1065C41.5098 67.525 42.4299 67.4816 43.0895 67.985C47.3598 71.2572 53.5223 70.9447 57.4281 67.0302C61.3339 63.1244 61.655 56.962 58.3829 52.6916C57.8794 52.032 57.9228 51.112 58.5044 50.5304L61.6116 47.4232C62.2886 46.7462 63.417 46.7809 64.0246 47.5273C70.0308 54.8008 69.6315 65.6241 62.8268 72.4289C59.2161 76.0396 54.4597 77.8536 49.712 77.8536V77.8449Z" />
      </g>
    </svg>
  );
}

export function CastGlyph({ size = 16, className }: GlyphProps) {
  return (
    <Svg size={size} className={className}>
      <path {...stroke} d="M5 6.2h14c.99 0 1.8.81 1.8 1.8v8.8c0 .99-.81 1.8-1.8 1.8H15" />
      <path {...stroke} d="M3.5 16.5a4.5 4.5 0 0 1 4.5 4.5M3.5 13a8 8 0 0 1 8 8" />
      <path fill="currentColor" d="M3.5 19.5a1.5 1.5 0 0 1 1.5 1.5H3.5z" />
    </Svg>
  );
}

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
