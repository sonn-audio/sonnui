/**
 * Sonn as an app of its own on a computer: an icon in the Dock or the taskbar, and a window without
 * the browser's bars. A browser that installs it itself is asked to by the row under the name
 * (`YouPanel`); this says where it is in the menus of one that does not.
 */
import { Modal } from '@/art/Modal';
import { useT } from '@/i18n';
import { desk, onMac } from '@/shell/browserBars';

export function AsApp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const title = t(onMac ? 'asApp.mac' : 'asApp.computer');
  if (!desk) return null;
  return (
    <Modal open={open} label={title} onClose={onClose}>
      <div className="cx-onphone-say">
        <h2 className="disp">{title}</h2>
        <p>{t('asApp.lead')}</p>
        <p className="cx-onphone-url">{t(`asApp.how.${desk}`)}</p>
        <button type="button" className="cx-modal-btn" data-go onClick={onClose}>
          {t('asApp.done')}
        </button>
      </div>
    </Modal>
  );
}
