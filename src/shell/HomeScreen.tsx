/**
 * "Put Sonn on your home screen", before the player opens.
 *
 * In a browser the player stands between two bars that are not its own. So a phone is shown the way
 * out of them first, before signing in: what is on the home screen signs in by itself, and a password
 * typed in the browser would be typed twice. It can always be passed by, and is then asked once more
 * some days later; after that it is a row in the menu (`homeScreen`).
 *
 * An iPhone has to be told the taps, and an arrow stands at the edge where the first of them is.
 * Android gets a button that does it.
 */
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { homeScreenAsked, setFullScreen, sharePlace, useInstall, way } from '@/shell/browserBars';

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

const ICONS: Record<'page' | 'dots' | 'share' | 'add', ReactNode> = {
  page: <path {...line} d="M6 5h12v8H6zM6 17h12M6 20h7" />,
  dots: <path {...line} strokeWidth={2.4} d="M6 12h.01M12 12h.01M18 12h.01" />,
  share: <path {...line} d="M12 14.5V3.5M8.5 7L12 3.5 15.5 7M8 10H6v10.5h12V10h-2" />,
  add: <path {...line} d="M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 8.5v7M8.5 12h7" />,
};

function Step({ icon, children }: { icon: keyof typeof ICONS; children: ReactNode }) {
  return (
    <li>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ICONS[icon]}
      </svg>
      <span>{children}</span>
    </li>
  );
}

export function HomeScreen({ onDone }: { onDone: () => void }) {
  const t = useT();
  const install = useInstall();
  const pass = (): void => {
    homeScreenAsked();
    onDone();
  };
  const ios = way === 'ios';
  const menu = sharePlace === 'page' || sharePlace === 'dots' ? sharePlace : null;

  return (
    <div className="hs" role="dialog" aria-modal="true" aria-label={t(ios || install ? 'homeScreen.title' : 'homeScreen.fullTitle')}>
      <div className="hs-body">
        <img className="hs-icon" src={`${import.meta.env.BASE_URL}icons/apple-touch-icon-v3.png`} alt="" width={84} height={84} />
        <h1>{t(ios || install ? 'homeScreen.title' : 'homeScreen.fullTitle')}</h1>
        <p>{t('homeScreen.lead')}</p>

        {ios ? (
          <ol className="hs-steps">
            {menu && <Step icon={menu}>{t(`homeScreen.open.${menu}`)}</Step>}
            <Step icon="share">{t(menu ? 'homeScreen.share.inMenu' : `homeScreen.share.${sharePlace === 'top' ? 'top' : 'bar'}`)}</Step>
            <Step icon="add">{t('homeScreen.add')}</Step>
          </ol>
        ) : (
          <button
            type="button"
            className="hs-go"
            onClick={() => {
              if (install) {
                void install().then((taken) => taken && onDone());
              } else {
                setFullScreen(true);
                onDone();
              }
            }}
          >
            {t(install ? 'homeScreen.install' : 'homeScreen.full')}
          </button>
        )}

        <button type="button" className="hs-pass" onClick={pass}>
          {t('homeScreen.pass')}
        </button>
      </div>

      {ios && (
        <svg className="hs-arrow" data-at={sharePlace} viewBox="0 0 24 40" aria-hidden="true">
          <path {...line} d="M12 2v35M4 29l8 8 8-8" />
        </svg>
      )}
    </div>
  );
}
