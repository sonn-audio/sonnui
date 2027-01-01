/**
 * How this browser gets the player without its bars, and whether it has been asked.
 *
 *  - **iOS** has no API to install with: it goes by hand through the browser's Share, and where that
 *    is differs per browser and per Safari (`sharePlace`).
 *  - **Android** installs through `beforeinstallprompt`, which Chromium fires over https only. At a
 *    plain address in the house there is the Fullscreen API: it needs a tap, and ends with the page.
 *    So once chosen it is kept, and the first tap of the next visit brings it back.
 *
 * Installed already, or shown inside another app's frame (Home Assistant), there is nothing to ask.
 */
import { useEffect, useState } from 'react';
import { backFromHomeAssistant } from '@/state/homeAssistantReturn';
import { cameBack } from '@/shell/Updating';

/** The slice of `BeforeInstallPromptEvent` used here; the type is not in lib.dom. */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const ASKED_KEY = 'sonn.player.homescreen';
const FULL_KEY = 'sonn.player.fullscreen';
/** Gone on in the browser, it is asked once more after this, and then never again. */
const AGAIN_MS = 3 * 24 * 60 * 60_000;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Not kept, it is asked again on the next visit.
  }
}

const agent = navigator.userAgent;
const installed =
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches;
/** In the frame of another app there is no page of its own to keep. */
export const embedded = window.self !== window.top;
/* An iPad says it is a Mac; a Mac has no touch screen. */
const iPad = /ipad/i.test(agent) || (/macintosh/i.test(agent) && navigator.maxTouchPoints > 1);
/* A web view inside an app has no Share of the browser's, and does not name Safari. */
const ios = (iPad || /iphone|ipod/i.test(agent)) && /safari\//i.test(agent);
const android = /android/i.test(agent) && document.fullscreenEnabled;

/** What this browser can do about its bars; null where there is nothing to offer. */
export const way: 'ios' | 'android' | null = installed || embedded ? null : ios ? 'ios' : android ? 'android' : null;

export const onMac = /macintosh/i.test(agent) && !iPad;
const safariMajor = Number(/version\/(\d+)/i.exec(agent)?.[1] ?? 0);

/** On a computer: the browser whose menus can make it an app; null where none can (Firefox), or it is one. */
export const desk: 'safari' | 'chrome' | 'edge' | null = (() => {
  if (installed || embedded || way || /android|mobile/i.test(agent)) return null;
  if (/edg\//i.test(agent)) return 'edge';
  if (/opr\//i.test(agent)) return null;
  if (/chrome\//i.test(agent)) return 'chrome';
  // Add to Dock came with Safari 17.
  return onMac && /safari\//i.test(agent) && safariMajor >= 17 ? 'safari' : null;
})();

/**
 * Where Share is: `page`, in the menu left of the address (Safari 27); `dots`, behind the three dots
 * right of it (Safari 26); `bar`, in the middle of the bar at the foot (older); `top`, at the top right
 * (an iPad, and the other browsers).
 */
export const sharePlace: 'page' | 'dots' | 'bar' | 'top' = (() => {
  if (iPad || /crios|fxios|edgios|opt\//i.test(agent)) return 'top';
  // iOS itself stands still at 18 in what Safari says of itself; its own version does not.
  return safariMajor >= 27 ? 'page' : safariMajor === 26 ? 'dots' : 'bar';
})();

/** Ask before the player opens: on the first visit, and once more some days after. */
export function homeScreenDue(): boolean {
  if (!way || backFromHomeAssistant || cameBack || (way === 'android' && read(FULL_KEY))) return false;
  const [at = 0, times = 0] = (read(ASKED_KEY) ?? '').split(' ').map(Number);
  return times === 0 || (times === 1 && Date.now() - at > AGAIN_MS);
}

/** Gone on in the browser. */
export function homeScreenAsked(): void {
  const times = Number((read(ASKED_KEY) ?? '').split(' ')[1] ?? 0);
  write(ASKED_KEY, `${Date.now()} ${times + 1}`);
}

/* Chromium fires this once, early, so it is caught before anything is mounted. */
let prompt: InstallPrompt | null = null;
const told = new Set<() => void>();
const tell = (): void => told.forEach((one) => one());
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  prompt = event as InstallPrompt;
  tell();
});
window.addEventListener('appinstalled', () => {
  prompt = null;
  tell();
});

/** The browser's own install, where it has one: answers whether it was taken. Null where it has none. */
export function useInstall(): (() => Promise<boolean>) | null {
  const [ready, setReady] = useState(prompt !== null);
  useEffect(() => {
    const now = (): void => setReady(prompt !== null);
    now();
    told.add(now);
    return () => void told.delete(now);
  }, []);
  if (!ready) return null;
  return async () => {
    const event = prompt;
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    // Spent either way; a later visit gets a new one.
    prompt = null;
    tell();
    return outcome === 'accepted';
  };
}

const fill = (): Promise<void> => document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);

/** Full screen on or off, and kept. Only from a press: a browser refuses it otherwise. */
export function setFullScreen(on: boolean): void {
  write(FULL_KEY, on ? '1' : null);
  if (on) void fill();
  else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/** Whether the page fills the screen now. */
export function useFullScreen(): boolean {
  const [on, setOn] = useState(document.fullscreenElement !== null);
  useEffect(() => {
    const now = (): void => setOn(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', now);
    return () => document.removeEventListener('fullscreenchange', now);
  }, []);
  return on;
}

/* Chosen on an earlier visit: the first tap of this one brings it back. */
if (way === 'android' && read(FULL_KEY)) {
  window.addEventListener(
    'click',
    () => {
      if (read(FULL_KEY) && !document.fullscreenElement) void fill();
    },
    { capture: true, once: true },
  );
}
