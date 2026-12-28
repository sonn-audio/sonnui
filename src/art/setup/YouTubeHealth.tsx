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
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

export function YouTubeHealth({ music, accounts }: { music: boolean; accounts: string[] }) {
  const api = useApi();
  const t = useT();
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
      <span className="cx-sx-lbl">{t('youTubeHealth.whatItPlaysWith')}</span>
      {music &&
        status?.bridges
          .filter((bridge) => accounts.includes(bridge.id))
          .map((bridge) => (
            <Item
              key={bridge.id}
              name={bridge.label}
              desc={[
                t(`youTubeHealth.cookie.${bridge.cookie.state}`),
                bridge.potTokenUrl
                  ? bridge.potServer?.ok
                    ? t('youTubeHealth.potOk')
                    : bridge.potServer?.error
                      ? t('youTubeHealth.potNoAnswerWhy', { error: bridge.potServer.error })
                      : t('youTubeHealth.potNoAnswer')
                  : t('youTubeHealth.noPot'),
              ].join(' ')}
              control={
                <Btn quiet onClick={() => void act(`check:${bridge.id}`, () => api.checkYtmusic(bridge.id))} busy={busy === `check:${bridge.id}`} disabled={busy !== null}>
                  {t('youTubeHealth.check')}
                </Btn>
              }
            />
          ))}
      {music && anyHelper && plugin && !plugin.installed && (
        <Item
          name={t('youTubeHealth.plugin')}
          desc={t('youTubeHealth.pluginDesc')}
          control={
            <Btn onClick={() => void act('plugin', () => api.installPotPlugin())} busy={busy === 'plugin'} disabled={busy !== null}>
              {t('youTubeHealth.install')}
            </Btn>
          }
        />
      )}
      {ytdlp && (
        <Item
          name="yt-dlp"
          desc={
            !ytdlp.version
              ? t('youTubeHealth.notInstalled')
              : ytdlp.updateAvailable
                ? t('youTubeHealth.updateAvailable', { version: ytdlp.version, latest: String(ytdlp.latest) })
                : t('youTubeHealth.newest', { version: ytdlp.version })
          }
          control={
            ytdlp.updateAvailable || !ytdlp.version ? (
              <Btn onClick={() => void act('ytdlp', () => api.updateYtdlp())} busy={busy === 'ytdlp'} disabled={busy !== null}>
                {t('youTubeHealth.update')}
              </Btn>
            ) : null
          }
        />
      )}
      <Note text={said} alert />
    </>
  );
}
