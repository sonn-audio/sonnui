/**
 * What YouTube plays with, under its accounts in the source's panel (`SourcePanel`): yt-dlp, which
 * unlocks every track and goes stale as YouTube changes, with its update; for YouTube Music, whether
 * each account's cookie still signs in, and the PO Token helper and plugin its better streams need.
 *
 * A cookie that expired reads as an empty library and nothing else, so this is where it is told.
 */
import { useCallback, useEffect, useState } from 'react';
import type { YtDlpStatus, YtMusicStatus } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Item, Note } from '@/art/settings/Panel';
import { useApi } from '@/state/ServerContext';

const COOKIE_WORDS: Record<YtMusicStatus['bridges'][number]['cookie']['state'], string> = {
  ok: 'The cookie signs in: your library is there.',
  expired: 'The cookie no longer signs in. Remove the account and sign in again with a fresh one.',
  invalid: 'This is not the cookie of a signed-in browser.',
  missing: 'No cookie: search only.',
  unknown: 'Not checked yet.',
};

export function YouTubeHealth({ music, accounts }: { music: boolean; accounts: string[] }) {
  const api = useApi();
  const [ytdlp, setYtdlp] = useState<YtDlpStatus | null>(null);
  const [status, setStatus] = useState<YtMusicStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const read = useCallback(async (): Promise<void> => {
    const [tool, ytm] = await Promise.all([api.ytdlpStatus().catch(() => null), music ? api.ytmusicStatus().catch(() => null) : Promise.resolve(null)]);
    setYtdlp(tool);
    setStatus(ytm);
  }, [api, music]);
  useEffect(() => {
    void read();
  }, [read, accounts.join()]);

  const act = async (key: string, does: () => Promise<unknown>): Promise<void> => {
    setBusy(key);
    setSaid(null);
    try {
      await does();
      await read();
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(null);
    }
  };

  const plugin = status?.potPlugin;
  const anyHelper = status?.bridges.some((bridge) => bridge.potTokenUrl) ?? false;
  return (
    <>
      <span className="cx-sx-lbl">What it plays with</span>
      {music &&
        status?.bridges
          .filter((bridge) => accounts.includes(bridge.id))
          .map((bridge) => (
            <Item
              key={bridge.id}
              name={bridge.label}
              desc={[
                COOKIE_WORDS[bridge.cookie.state],
                bridge.potTokenUrl ? (bridge.potServer?.ok ? 'Its PO Token helper answers: 256 kbps.' : `Its PO Token helper does not answer${bridge.potServer?.error ? `: ${bridge.potServer.error}` : ''}.`) : 'No PO Token helper: standard quality.',
              ].join(' ')}
              control={
                <Btn quiet onClick={() => void act(`check:${bridge.id}`, () => api.checkYtmusic(bridge.id))} busy={busy === `check:${bridge.id}`} disabled={busy !== null}>
                  Check
                </Btn>
              }
            />
          ))}
      {music && anyHelper && plugin && !plugin.installed && (
        <Item
          name="PO Token plugin"
          desc="yt-dlp needs it to ask the helper; it is not installed yet."
          control={
            <Btn onClick={() => void act('plugin', () => api.installPotPlugin())} busy={busy === 'plugin'} disabled={busy !== null}>
              Install
            </Btn>
          }
        />
      )}
      {ytdlp && (
        <Item
          name="yt-dlp"
          desc={
            !ytdlp.version
              ? 'Not installed: YouTube cannot play without it.'
              : ytdlp.updateAvailable
                ? `Version ${ytdlp.version}; ${ytdlp.latest} is out. An old one is the usual reason YouTube fails or sounds worse.`
                : `Version ${ytdlp.version}, the newest. It unlocks every YouTube track, for all YouTube accounts here.`
          }
          control={
            ytdlp.updateAvailable || !ytdlp.version ? (
              <Btn onClick={() => void act('ytdlp', () => api.updateYtdlp())} busy={busy === 'ytdlp'} disabled={busy !== null}>
                Update
              </Btn>
            ) : null
          }
        />
      )}
      <Note text={said} alert />
    </>
  );
}
