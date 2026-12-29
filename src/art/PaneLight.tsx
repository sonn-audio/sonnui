/**
 * The light under the page: one sleeve, blurred past knowing, across the head of the pane.
 *
 * A page says what its light is (`useLight`): Home the record that plays in the house, Discover the
 * one it puts forward, the playlists the one pointed at. The rest of the collection has none: its
 * sleeves are its colour. The light itself lies under the pages, in the pane, so it keeps its own pace while they change in a beat: it warms up after a page has come and dies down when
 * the page that set it goes.
 *
 * A record's own page keeps its wash in the page (`.cx-browse-bg`): it is the record's, not the
 * room's, and leaves with it.
 */
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Crossfade } from '@/art/Crossfade';

export type Light = {
  /** Changes when the sleeve does; drives the dissolve. */
  key: string;
  /** `url("…")`, ready for `background-image`. */
  cover: string;
};

const SetLight = createContext<((light: Light | null) => void) | null>(null);

export function LightProvider({ set, children }: { set: (light: Light | null) => void; children: ReactNode }) {
  return <SetLight.Provider value={set}>{children}</SetLight.Provider>;
}

/**
 * This page's light while it is shown; none when it goes. Where no pane holds a light, as on a
 * phone, nothing happens.
 */
export function useLight(light: Light | null): void {
  const set = useContext(SetLight);
  const key = light?.key ?? null;
  const cover = light?.cover ?? null;
  useEffect(() => {
    if (!set) {
      return undefined;
    }
    set(key && cover ? { key, cover } : null);
    return () => set(null);
    // `key` decides; `cover` is what it names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set, key]);
}

export function PaneLight({ light, on }: { light: Light | null; on: boolean }) {
  return (
    <div className="cx-light" data-on={(on && light !== null) || undefined} aria-hidden="true">
      <Crossfade
        artKey={light?.key ?? 'none'}
        cover={light?.cover}
        render={(slot) => slot.cover && <span className="cx-light-art" style={{ backgroundImage: slot.cover }} />}
      />
    </div>
  );
}
