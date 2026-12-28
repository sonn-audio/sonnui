/**
 * Who has the player open.
 *
 * `Root` asks the server once, at the door, and passes the answer down: the top line names the
 * person and is where they leave (`TopLine`), and so is the phone's `more` sheet. Null when nobody
 * is named: a server without accounts, or one too old to have a door. Then neither shows.
 */
import { createContext, useContext } from 'react';

export type Session = {
  username: string;
  /** The account manages this house. Not whether the admin's rights are open right now. */
  admin: boolean;
  /** Ends the session in this browser and starts the player again, at the door. */
  signOut: () => void;
  /**
   * Clears the server's whole configuration and starts it again, new, after the account's password
   * as the yes. Answers the sentence to show when it did not, null when it did; then the player starts
   * again too, at the welcome. Only an admin's.
   */
  clearServer?: (password: string) => Promise<string | null>;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session | null {
  return useContext(SessionContext);
}
