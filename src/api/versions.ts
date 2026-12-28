/**
 * Versions, as the updates read them: which is newer, which web app fits this core, and when a
 * chosen core is a step back or onto a less steady channel.
 */
import type { CoreChannel, LatestVersions } from '@/api/client';

/**
 * A version as it is read: a release by its number, and a dev build, which is numbered by the moment
 * it was built (in UTC), by that moment.
 */
export function readVersion(version: string): { number: string; built: Date | null } {
  const bare = version.replace(/^v/i, '');
  const [, number, y, mo, d, h, mi] = /^(.+)\.(20\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\d\d$/.exec(bare) ?? [];
  if (!number) return { number: bare, built: null };
  return { number, built: new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))) };
}

type Parsed = { parts: number[]; pre: string | null };

function parse(version: string | null | undefined): Parsed | null {
  const bare = (version ?? '').trim().replace(/^v/i, '').split('+', 1)[0] ?? '';
  if (!bare) return null;
  const dash = bare.indexOf('-');
  const main = dash < 0 ? bare : bare.slice(0, dash);
  const pre = dash < 0 ? null : bare.slice(dash + 1) || null;
  const parts = main.split('.').map((part) => Number.parseInt(part, 10));
  if (parts.some((part) => Number.isNaN(part))) return null;
  while (parts.length < 3) parts.push(0);
  return { parts, pre };
}

/** A release outranks its prereleases; prereleases go by their dotted parts, numbers by value. */
function comparePre(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const as = a.split('.');
  const bs = b.split('.');
  for (let i = 0; i < Math.max(as.length, bs.length); i += 1) {
    const x = as[i];
    const y = bs[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) return Number(x) < Number(y) ? -1 : 1;
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** Below zero when `a` is older than `b`; zero when either is not a version. */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return 0;
  for (let i = 0; i < Math.max(x.parts.length, y.parts.length); i += 1) {
    const d = (x.parts[i] ?? 0) - (y.parts[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return comparePre(x.pre, y.pre);
}

export function isPrerelease(version: string | null | undefined): boolean {
  return parse(version)?.pre != null;
}

/** A build of every change, as the dev channel publishes them. */
export function isDevBuild(version: string | null | undefined): boolean {
  return /(^|\.)dev(\.|$)/.test(parse(version)?.pre ?? '');
}

/** Whether the running core is at least what a release asks for; asking nothing, it is. */
function meets(core: string, minimum: string | null): boolean {
  if (!minimum || !parse(minimum) || !parse(core)) return true;
  return compareVersions(core, minimum) >= 0;
}

/**
 * What a web app is offered: on a prerelease core its prerelease first, then its release, the
 * newest this core can run. When none fits the newest is still named, with the core it needs.
 */
export function bundleOffer(opts: {
  installed: string | null;
  core: string;
  release: string | null;
  releaseNeeds: string | null;
  pre: string | null;
  preNeeds: string | null;
  /** A dev server installs the newest whatever it asks for. */
  anyCore: boolean;
}): { latest: string | null; behind: boolean; needs: string | null } {
  const candidates: { version: string; needs: string | null }[] = [];
  if (isPrerelease(opts.core) && opts.pre) candidates.push({ version: opts.pre, needs: opts.preNeeds });
  if (opts.release) candidates.push({ version: opts.release, needs: opts.releaseNeeds });
  const fits = opts.anyCore ? candidates[0] : candidates.find((c) => meets(opts.core, c.needs));
  const chosen = fits ?? candidates[0];
  if (!chosen) return { latest: null, behind: false, needs: null };
  const behind = opts.installed ? compareVersions(opts.installed, chosen.version) < 0 : true;
  return { latest: chosen.version, behind, needs: fits || !behind ? null : chosen.needs };
}

type Dated = { version: string; channel: string; publishedAt: string | null };

/**
 * Whether a core is a step back from the running one. Between a dev build and a release the
 * numbers say little (a dev build carries the next version's number), so there the dates decide.
 */
export function isStepBack(candidate: Dated, running: string, list: Dated[]): boolean {
  const current = list.find((entry) => entry.version === running);
  if (current && (candidate.channel === 'dev') !== (current.channel === 'dev')) {
    const then = candidate.publishedAt ? Date.parse(candidate.publishedAt) : NaN;
    const now = current.publishedAt ? Date.parse(current.publishedAt) : NaN;
    if (Number.isFinite(then) && Number.isFinite(now)) return then < now;
  }
  return compareVersions(candidate.version, running) < 0;
}

const STEADINESS: Record<string, number> = { stable: 0, testing: 1, beta: 1, dev: 2 };

/** The less steady channel a chosen core moves to, when it moves to one. */
export function lessSteady(chosen: CoreChannel, running: string | null): 'beta' | 'dev' | null {
  const to = STEADINESS[chosen];
  const from = STEADINESS[running ?? ''];
  if (to === undefined || from === undefined || to <= from) return null;
  return chosen === 'dev' ? 'dev' : 'beta';
}

/** Dev builds are shown on a dev core, or when chosen; the choice is the admin UI's as well. */
const DEV_BUILDS = 'sonn.admin.showDevBuilds';

export function devBuildsChosen(): boolean | null {
  try {
    const kept = localStorage.getItem(DEV_BUILDS);
    return kept === '1' ? true : kept === '0' ? false : null;
  } catch {
    return null;
  }
}

export function chooseDevBuilds(on: boolean): void {
  try {
    localStorage.setItem(DEV_BUILDS, on ? '1' : '0');
  } catch {
    /* Not kept: it holds for this visit. */
  }
}

/** Without dev builds, a dev build offered is no offer, and the channel is the core's own. */
export function withoutDevBuilds(latest: LatestVersions, core: string | null): LatestVersions {
  if (!isDevBuild(latest.coreOffered) && latest.coreChannel !== 'dev') return latest;
  const own = parse(core);
  return {
    ...latest,
    coreOffered: isDevBuild(latest.coreOffered) ? null : latest.coreOffered,
    coreChannel: !own ? null : !own.pre ? 'stable' : isDevBuild(core) ? 'dev' : 'beta',
  };
}
