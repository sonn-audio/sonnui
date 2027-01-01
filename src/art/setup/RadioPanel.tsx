/**
 * Radio, in the settings panel: what the radio's page cannot do itself. Finding a station, keeping it and
 * letting it go happen there; here is which broadcasters come with the server, and the two other ways into
 * the favourites: the presets of a TuneIn account, and a stream by its address.
 *
 * Opened from the head of the radio's page (`Browse`). Every change is saved as it is made.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { RadioConfig } from '@/api/client';
import { RadioGlyph } from '@/art/glyphs';
import { Group, SettingsPanel } from '@/art/settings/Panel';
import { Act, Row, Said, Toggle, useChange } from '@/art/setup/parts';
import { readRadio } from '@/art/stations';
import { TuneInImport } from '@/art/TuneInImport';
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
      <Group label={t('radioPanel.addToFavorites')}>
        <Row name={t('radioPanel.importPresets')} note={t('radioPanel.importNote')}>
          <TuneInImport />
        </Row>
        <ByAddress />
      </Group>
    </SettingsPanel>
  );
}

/** A stream TuneIn does not have. */
function ByAddress() {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [stream, setStream] = useState('');
  const ready = Boolean(name.trim()) && /^https?:\/\//i.test(stream.trim());

  const add = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready || busy) return;
    const added = await run('add', async () => {
      await api.addStation({ name: name.trim(), stream: stream.trim() });
      await readRadio(api);
    });
    if (added) {
      setName('');
      setStream('');
      setOpen(false);
    }
  };

  return (
    <Row name={t('radioPanel.byAddress')} note={t('radioPanel.byAddressNote')} act={<Act onClick={() => setOpen((was) => !was)} expanded={open}>{t(open ? 'radioPanel.close' : 'radioPanel.add')}</Act>}>
      {open && (
        <form className="cx-sx-form" onSubmit={(event) => void add(event)}>
          <input className="cx-sx-input" aria-label={t('radioPanel.name')} placeholder={t('radioPanel.namePlaceholder')} value={name} onChange={(event) => setName(event.target.value)} />
          <input className="cx-sx-input" aria-label={t('radioPanel.streamAddress')} placeholder="https://…" value={stream} onChange={(event) => setStream(event.target.value)} spellCheck={false} autoCapitalize="none" />
          <button className="cx-sx-btn" type="submit" disabled={!ready || busy !== null}>
            {t(busy ? 'radioPanel.adding' : 'radioPanel.addStationButton')}
          </button>
        </form>
      )}
      <Said text={said?.text} />
    </Row>
  );
}
