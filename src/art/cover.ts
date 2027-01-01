/**
 * Artwork as a CSS background, for the art player.
 *
 * The technical player uses `<Cover>`, an `<img>` with an error fallback. This face wants the same
 * picture as a *background* — blurred behind the stage, cropped into a 40px chip, filling a
 * `background-position: center 30%` wash — and none of that is an image element.
 *
 * The url is `/zones/{id}/cover`, not `track.coverUrl`, for the reason the contract gives:
 * `coverUrl` is the artwork's real location, which can be a remote CDN, a data uri, or an address
 * only the server can reach. The per-zone route is one address that follows whatever the zone is
 * playing — and `cacheKey` is how it stays correct, since that address deliberately does not change
 * when the picture does. Varying an otherwise-ignored parameter with something that moves per track
 * is the contract's own suggested fix.
 *
 * A zone playing nothing answers 404, and a failed background is simply absent — which is why every
 * caller must still draw its placeholder underneath rather than relying on the image to arrive.
 *
 * That placeholder is the house sleeve (`--cx-sleeve`, see `art.css`), which every sleeve wears by
 * itself when no picture is set on it. So a track without artwork gets no url here at all: the
 * server says so with an empty `coverUrl` — a line-in is the plain case, it has a name and nothing
 * to look at — and asking the cover route anyway only laid a 404 over the sleeve. The sleeve is
 * deliberately not put *under* a real picture: a station's logo is often see-through, and the
 * house's mark would stand behind it.
 *
 * One source is not the house's to put its mark on: what a speaker plays by itself (`outside.ts`).
 * `zoneSleeveCss` gives that its own sleeve, and is what every sleeve of a room asks; the light
 * behind the stage asks `zoneCoverCss`, because a mark throws no light.
 */
import type { ApiClient } from '@/api/client';
import type { ApiZoneState } from '@/api/types';
import { isOutside } from '@/art/outside';

/**
 * What a sleeve that has the page asks for. It is drawn up to 860 px, and twice that in dots on most
 * screens: at 640 it was soft. A source that has no larger picture sends the one it has.
 */
export const LARGE = 1200;

/** `url("…")` for a zone's current artwork, or undefined when there is nothing to show. */
export function zoneCoverCss(
  api: ApiClient,
  zone: ApiZoneState | null | undefined,
  size = LARGE,
): string | undefined {
  if (!zone?.track?.coverUrl) {
    return undefined;
  }
  return `url("${api.coverUrl(zone.id, { size, cacheKey: zone.track.coverUrl })}")`;
}

/**
 * Said in the address of a picture that is a station's logo. A logo is as wide as it happens to be and has to be
 * seen whole, where a sleeve is square and fills its place: `app.css` draws an address with this at its full width.
 * It travels with the picture, so every place that shows one has it, a picture on its way elsewhere too.
 */
const LOGO = '#logo';

export const isLogo = (cover: string): boolean => cover.endsWith(`${LOGO}")`);

/** Whether a room shows the logo of its station, and not the sleeve of a song on it. */
export function showsLogo({ source, track }: ApiZoneState): boolean {
  return source?.kind === 'radio' && (!source.station?.logoUrl || source.station.logoUrl === track?.coverUrl);
}

/** What a room's sleeve wears: its artwork, or the outside mark for a source that is the speaker's own. */
export function zoneSleeveCss(
  api: ApiClient,
  zone: ApiZoneState | null | undefined,
  size = LARGE,
): string | undefined {
  const cover = zoneCoverCss(api, zone, size);
  if (cover && zone && showsLogo(zone)) {
    return cover.replace(/"\)$/, `${LOGO}")`);
  }
  return cover ?? (isOutside(zone) ? 'var(--cx-outside)' : undefined);
}

/** Where the radio catalogue keeps the logos of its stations. */
const STATION_LOGOS = /^https?:\/\/[^/]*radiotime-logos\./i;

/** The same, for a row that carries its own url (a queue entry, a recent, a browse tile). */
export function itemCoverCss(url: string | undefined): string | undefined {
  return url ? `url("${url}${STATION_LOGOS.test(url) ? LOGO : ''}")` : undefined;
}

/** The same where it is drawn large. Apple's address names the size it comes in; any other stays as it is. */
export function largeItemCoverCss(url: string | undefined): string | undefined {
  return itemCoverCss(url?.replace(/(\.mzstatic\.com\/.*\/)\d+x\d+[a-z]{2}\.(jpg|png|webp)$/i, `$1${LARGE}x${LARGE}bb.$2`));
}

/** From this much colour on, of 1, a sleeve lights the wall in full. */
const FULL_COLOUR = 0.35;

/**
 * How much light a room's sleeve throws, 0–1: as much as it has colour. One in black and white has
 * none to give, and lit as bright as the others it laid a grey mist over the page. A picture whose
 * colours the server does not know counts as coloured.
 */
export function lightOf({ track }: ApiZoneState): number {
  if (!track?.coverUrl) {
    return 0;
  }
  if (!track.colors) {
    return 1;
  }
  const colour = Math.max(
    ...[track.colors.primary, track.colors.accent].map((rgb) => (Math.max(...rgb) - Math.min(...rgb)) / Math.max(...rgb, 1)),
  );
  return Math.min(1, colour / FULL_COLOUR);
}
