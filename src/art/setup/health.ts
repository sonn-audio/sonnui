/**
 * What stands in the way of an account playing, said where the account stands: on its source's
 * row in Music's sources (`SourcesSetup`), on its row in the source's panel (`SourcePanel`) and on
 * its page (`ServicePage`).
 *
 * A service that stopped signing in shows as an empty library and nothing else, so the rows would
 * look fine while a room plays nothing. The server says what it found: an account it is refused
 * with (`/conditions`), a YouTube Music cookie that ran out (`/ytmusic/status`), a Tidal session
 * that ended and what Tidal sends (in the account). Told in words, never in a colour.
 */
import type { ApiClient, Condition, StoredService, TidalQuality, YtMusicStatus } from '@/api/client';
import { t } from '@/i18n';

/**
 * What is wrong: in a few words for a row, and in a sentence for the page that mends it.
 * `signIn`: signing in again mends it; otherwise it is only told.
 */
export type Trouble = { line: string; say: string; signIn: boolean };

export type Health = {
  /** The accounts the server is refused with, by id: streaming services and Spotify alike. */
  refused: Set<string>;
  /** Each YouTube Music account's cookie, as the server last found it. */
  cookies: Record<string, YtMusicStatus['bridges'][number]['cookie']>;
  conditions: Condition[];
};

export const HEALTHY: Health = { refused: new Set(), cookies: {}, conditions: [] };

/** Asks the server; YouTube Music only when there is an account of it. What does not answer is fine. */
export async function readHealth(api: ApiClient, accounts: StoredService[]): Promise<Health> {
  const [conditions, youtube] = await Promise.all([
    api.conditions().catch(() => [] as Condition[]),
    accounts.some((account) => account.provider === 'ytmusic') ? api.ytmusicStatus().catch(() => null) : Promise.resolve(null),
  ]);
  return {
    refused: new Set(conditions.filter((entry) => entry.kind === 'account').map((entry) => entry.id)),
    cookies: Object.fromEntries((youtube?.bridges ?? []).map((bridge) => [bridge.id, bridge.cookie])),
    conditions,
  };
}

const sent = (quality: TidalQuality): string => t(`health.quality.${quality}`);
const RANK: TidalQuality[] = ['LOW', 'HIGH', 'LOSSLESS', 'HI_RES_LOSSLESS'];

/** What is wrong with an account, or null when nothing the server knows of is. */
export function troubleOf(account: StoredService, health: Health): Trouble | null {
  const cookie = health.cookies[account.id];
  if (account.provider === 'ytmusic' && (cookie?.state === 'expired' || cookie?.state === 'invalid')) {
    return {
      signIn: true,
      line: t('health.cookieRanOut'),
      say: cookie.state === 'invalid' && cookie.message ? cookie.message : t('health.cookieRefused'),
    };
  }
  if (account.provider === 'tidal' && account.tidal?.refreshError) return { signIn: true, line: t('health.signInAgain'), say: t('health.tidalEnded') };
  if (health.refused.has(account.id)) return { signIn: true, line: t('health.signInAgain'), say: t('health.accountRefused') };
  if (account.provider === 'tidal') {
    const asked = account.tidalQuality ?? 'LOSSLESS';
    const delivered = account.tidal?.deliveredQuality;
    if (delivered && RANK.indexOf(delivered) < RANK.indexOf(asked)) {
      return { signIn: false, line: t('health.playsAt', { sent: sent(delivered), asked: sent(asked) }), say: t('health.tidalSends', { sent: sent(delivered) }) };
    }
  }
  return null;
}

/** The first trouble among a source's accounts, for its one row. */
export function troubleAmong(accounts: StoredService[], health: Health): Trouble | null {
  for (const account of accounts) {
    const trouble = troubleOf(account, health);
    if (trouble) return trouble;
  }
  return null;
}
