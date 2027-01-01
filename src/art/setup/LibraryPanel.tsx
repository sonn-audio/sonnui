/**
 * A share on the network added to the library: all there is to set up about the house's own files. This
 * server's folder is fixed, and what the library holds is looked after where it stands, in Collection's
 * `files` (`Files`).
 */
import { useEffect, useState } from 'react';
import { SignIn } from '@/art/FirstMusic';
import { FolderGlyph } from '@/art/glyphs';
import { Btn, Note, SettingsPanel } from '@/art/settings/Panel';
import { useT } from '@/i18n';

export function LibraryPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [added, setAdded] = useState<string | null>(null);
  useEffect(() => {
    if (open) setAdded(null);
  }, [open]);
  return (
    <SettingsPanel open={open} onClose={onClose} label={t('libraryPanel.addShare')} mark={<FolderGlyph size={22} />} title={t('libraryPanel.addShare')} sub={t('libraryPanel.shareDesc')}>
      {added ? (
        <>
          <Note text={t('libraryPanel.shareAdded', { share: added })} />
          <Btn onClick={() => setAdded(null)}>{t('libraryPanel.anotherShare')}</Btn>
        </>
      ) : (
        <SignIn id="share" name={t('libraryPanel.networkShare')} onIn={setAdded} />
      )}
    </SettingsPanel>
  );
}
