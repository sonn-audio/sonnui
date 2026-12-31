/**
 * Back from the sign-in at Home Assistant.
 *
 * The browser leaves the player for it and comes back to the player's own address with a code. That
 * is taken out of the address at once, so a reload or a bookmark does not send it twice, and handed
 * to the server before the player opens (`Root`). What came of it waits here for the screen that
 * began it: the first run, configure, or the Server page.
 */
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/client';

/** Whether the sign-in was begun on the Server page, kept in the tab while it is away. */
const FROM_SERVER = 'sonn.homeAssistant.fromServer';

/**
 * Sends the browser to Home Assistant's sign-in. With `rooms` its areas are to be the rooms, which
 * is asked where rooms are set up; without, it was begun on the Server page. Throws what the server says.
 */
export async function signInAtHomeAssistant(api: ApiClient, url: string, rooms: boolean): Promise<void> {
  const authorize = await api.connectHomeAssistant(url, window.location.origin + window.location.pathname, rooms);
  try {
    if (rooms) sessionStorage.removeItem(FROM_SERVER);
    else sessionStorage.setItem(FROM_SERVER, '1');
  } catch {
    // Without it, it comes back to Home.
  }
  window.location.assign(authorize);
}

function begunOnServer(): boolean {
  try {
    const from = sessionStorage.getItem(FROM_SERVER) !== null;
    sessionStorage.removeItem(FROM_SERVER);
    return from;
  } catch {
    return false;
  }
}

export type HomeAssistantReturn = { code: string | null; server: boolean };

function taken(): { code: string; state: string } | null {
  const query = new URLSearchParams(window.location.search);
  const code = query.get('code');
  const state = query.get('state');
  if (!code || !state) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  return { code, state };
}

const came = taken();

/** This visit is the way back from there: the splash says so while the server connects (`Root`). */
export const backFromHomeAssistant = came !== null;

let finishing: Promise<HomeAssistantReturn> | null = null;
let result: HomeAssistantReturn | null = null;

/** Hands the server what the browser came back with, once; nothing to do on any other visit. */
export function finishHomeAssistantReturn(api: ApiClient): Promise<HomeAssistantReturn | null> {
  if (!came) return Promise.resolve(null);
  if (finishing) return finishing;
  const server = begunOnServer();
  finishing = api.finishHomeAssistant(came.code, came.state).then(
    () => (result = { code: null, server }),
    (err: unknown) => (result = { code: err instanceof ApiError ? err.code : 'network-error', server }),
  );
  return finishing;
}

/** What came of it, with the reason when it did not work; null when this visit is no return. */
export function homeAssistantReturn(): HomeAssistantReturn | null {
  return result;
}

/** The screen that began it has it: it is not shown again. */
export function homeAssistantReturned(): void {
  result = null;
}
