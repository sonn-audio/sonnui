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

/** `url("…")` for a zone's current artwork, or undefined when there is nothing to show. */
export function zoneCoverCss(
  api: ApiClient,
  zone: ApiZoneState | null | undefined,
  size = 640,
): string | undefined {
  if (!zone?.track?.coverUrl) {
    return undefined;
  }
  return `url("${api.coverUrl(zone.id, { size, cacheKey: zone.track.coverUrl })}")`;
}

/** What a room's sleeve wears: its artwork, or the outside mark for a source that is the speaker's own. */
export function zoneSleeveCss(
  api: ApiClient,
  zone: ApiZoneState | null | undefined,
  size = 640,
): string | undefined {
  return zoneCoverCss(api, zone, size) ?? (isOutside(zone) ? 'var(--cx-outside)' : undefined);
}

/** The same, for a row that carries its own url (a queue entry, a recent, a browse tile). */
export function itemCoverCss(url: string | undefined): string | undefined {
  return url ? `url("${url}")` : undefined;
}
