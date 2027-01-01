/**
 * The way from a desk to the phone: a code for its camera, with the address under it.
 *
 * It comes up by itself once, when this browser has just set the server up, and is a row under the
 * name after that. The code is the address this page is open at. Open on the server itself that says
 * `localhost`, which on a phone is the phone, so there it is the server's address on the network.
 */
import { useEffect, useState } from 'react';
import qrcode from 'qrcode-generator';
import { Modal } from '@/art/Modal';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

const DUE_KEY = 'sonn.player.phone.due';
/** Home stands a moment before anything is laid over it. */
const SETTLE_MS = 1400;
const LOOPBACK = /^(localhost|127\.|\[::1\]$)/;

/** This browser is setting the server up; kept over the reload its first run may end with. */
export function phoneIsNext(): void {
  try {
    window.sessionStorage.setItem(DUE_KEY, '1');
  } catch {
    // Then it is only the row under the name.
  }
}

/** Opens it once after a first run, when `ready`. */
export function usePhoneNext(ready: boolean, open: () => void): void {
  useEffect(() => {
    if (!ready) return undefined;
    try {
      if (!window.sessionStorage.getItem(DUE_KEY)) return undefined;
    } catch {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      window.sessionStorage.removeItem(DUE_KEY);
      open();
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
    // `open` only sets a state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}

function Code({ text }: { text: string }) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  }
  // Four modules of white around it, as a camera asks.
  return (
    <svg className="cx-onphone-code" viewBox={`-4 -4 ${size + 8} ${size + 8}`} shapeRendering="crispEdges" aria-hidden="true">
      <path d={path} fill="#09090a" />
    </svg>
  );
}

export function OnPhone({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const api = useApi();
  const { protocol, hostname, port, host } = window.location;
  const here = LOOPBACK.test(hostname);
  const [address, setAddress] = useState<string | null>(here ? null : host);
  const [unknown, setUnknown] = useState(false);

  useEffect(() => {
    if (!open || !here) return;
    api.roomsConfig().then(
      (config) => {
        const ip = config.system?.audioserver?.ip;
        if (ip && !LOOPBACK.test(ip)) setAddress(port ? `${ip}:${port}` : ip);
        else setUnknown(true);
      },
      () => setUnknown(true),
    );
  }, [open, here, port, api]);

  const url = address && `${protocol}//${address}${import.meta.env.BASE_URL}`;
  return (
    <Modal open={open} label={t('onPhone.title')} onClose={onClose}>
      <div className="cx-onphone">
        {url && <Code text={url} />}
        <div className="cx-onphone-say">
          <h2 className="disp">{t('onPhone.title')}</h2>
          <p>{t(url || !unknown ? 'onPhone.say' : 'onPhone.unknown')}</p>
          {url && <p className="cx-onphone-url">{url}</p>}
          <button type="button" className="cx-modal-btn" data-go onClick={onClose}>
            {t('onPhone.done')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
