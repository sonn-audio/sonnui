/**
 * A new server, being set up from the player.
 *
 * `Root` learns it from the session (`setup`), keeps it while the answers come in, and passes it
 * down: Home is the setup while it lasts (`FirstRun`), and the frame keeps to the brand and the two
 * places meanwhile. Null on a server that is set up, which is every server but a new one.
 *
 * Each action answers with the sentence to show under it when it did not work, null when it did.
 */
import { createContext, useContext } from 'react';
import type { ApiPaired, ApiSetup } from '@/api/types';

export type FirstRun = {
  /** What the server still has to be told; null once a Miniserver has paired. */
  setup: ApiSetup | null;
  /** A Miniserver has paired: where its rooms came in, before the door. */
  paired: ApiPaired | null;
  /**
   * A backup was put back and the server is still new after it: the accounts it held, by name,
   * which this server could not open and took out. Null when nothing was restored.
   */
  restored: string[] | null;
  /** Starts the Loxone side so a Miniserver can find and pair the server, or stops it again. */
  connectLoxone: (enabled: boolean) => Promise<string | null>;
  /** The areas of Home Assistant that are rooms. */
  chooseAreas: (areas: string[]) => Promise<string | null>;
  /** Leaves Home Assistant again, back to the question where the rooms come from. */
  leaveHomeAssistant: () => Promise<string | null>;
  /**
   * Puts back a configuration exported earlier, read from the file chosen. Set up after it, the
   * player starts again at the door; still new, the first run goes on from what it brought.
   */
  restore: (file: File) => Promise<string | null>;
  /** Makes the first account, an admin, and signs it in: the first run ends here. */
  makeAccount: (username: string, password: string) => Promise<string | null>;
  /**
   * The Miniserver's rooms are here: the first run is over, and the player starts again at the
   * door, where one of its users signs in.
   */
  toDoor: () => void;
};

export const FirstRunContext = createContext<FirstRun | null>(null);

export function useFirstRun(): FirstRun | null {
  return useContext(FirstRunContext);
}
