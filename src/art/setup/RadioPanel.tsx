/**
 * Radio, in the settings panel: what the radio's page cannot do itself. Finding a station, keeping it and
 * letting it go happen there; here is which broadcasters come with the server, whose cover stands
 * there while a song plays, and the way to add a stream that TuneIn does not have.
 *
 * Opened from the head of the radio's page (`Browse`). Every change is saved as it is made.
 */
import { useCallback, useEffect, useState } from 'react';
import type { RadioConfig } from '@/api/client';
import { AddStream } from '@/art/AddStream';
import { RadioGlyph } from '@/art/glyphs';
import { Group, SettingsPanel } from '@/art/settings/Panel';
import { Row, Said, Toggle, useChange } from '@/art/setup/parts';
import { readRadio } from '@/art/stations';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

export function RadioPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi();
  const t = useT();
  const [radio, setRadio] = useState<RadioConfig | null>(null);
  const { busy, said, run } = useChange();

  const read = useCallback(async (): Promise<void> => {
    const config = await api.roomsConfig().catch(() => null);
    if (config) setRadio(config.content?.radio ?? {});
  }, [api]);
  useEffect(() => {
    if (open) void read();
  }, [open, read]);

  const paradise = radio?.radioParadise?.enabled !== false;
  const soma = radio?.somaFm?.enabled === true;
  const covers = radio?.songCovers?.enabled === true;

  const toggle = (key: 'radioParadise' | 'somaFm' | 'songCovers', enabled: boolean): Promise<boolean> =>
    run(key, async () => {
      await api.saveRadio({ [key]: { enabled } });
      await Promise.all([read(), readRadio(api)]);
    });

  return (
    <SettingsPanel open={open} onClose={onClose} label={t('radioPanel.radio')} mark={<RadioGlyph size={22} />} title={t('radioPanel.radio')} sub={t('radioPanel.sub')}>
      <Group label={t('radioPanel.comesWith')}>
        <Row name="Radio Paradise" note={t('radioPanel.paradiseNote')} on={paradise} act={<Toggle on={paradise} busy={busy === 'radioParadise'} onChange={(next) => void toggle('radioParadise', next)} title="Radio Paradise" />} />
        <Row name="SomaFM" note={t('radioPanel.somaNote')} on={soma} act={<Toggle on={soma} busy={busy === 'somaFm'} onChange={(next) => void toggle('somaFm', next)} title="SomaFM" />} />
      </Group>
      <Group label={t('radioPanel.whilePlaying')}>
        <Row name={t('radioPanel.songCovers')} note={t('radioPanel.songCoversNote')} on={covers} act={<Toggle on={covers} busy={busy === 'songCovers'} onChange={(next) => void toggle('songCovers', next)} title={t('radioPanel.songCovers')} />} />
        <Said text={said?.text} />
      </Group>
      <Group label={t('browse.radio.add')}>
        <AddStream focus={false} onAdded={onClose} />
      </Group>
    </SettingsPanel>
  );
}
