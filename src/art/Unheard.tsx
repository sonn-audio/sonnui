/**
 * An input that plays while no room listens: a turntable put on by hand, or left turning.
 *
 * Home says it, with the way to listen in the room that is held; everywhere else the way to the
 * inputs carries the moving bars. Nothing is said of an input the server cannot tell about.
 */
import { useEffect, useState } from 'react';
import type { ApiInput, ApiZoneState } from '@/api/types';
import { Bars, SpeakerGlyph } from '@/art/glyphs';
import { useT } from '@/i18n';
import { useServer } from '@/state/ServerContext';

const readers = new Set<() => void>();

/** After one was set up or taken away, which the server does not tell. */
export function askInputs(): void {
  readers.forEach((read) => read());
}

/** What is wired in, read again when something begins to sound on it or goes quiet. */
export function useInputs(): ApiInput[] {
  const { api, store } = useServer();
  const [inputs, setInputs] = useState<ApiInput[]>([]);
  useEffect(() => {
    let live = true;
    const read = (): void => {
      void api.getInputs().then((next) => live && setInputs(next), () => undefined);
    };
    read();
    const off = store.subscribeInputs(read);
    readers.add(read);
    return () => {
      live = false;
      readers.delete(read);
      off();
    };
  }, [api, store]);
  return inputs;
}

export function isUnheard(input: ApiInput, zones: ApiZoneState[]): boolean {
  return input.signal === true && !zones.some(({ state, source }) => state === 'playing' && source?.kind === 'linein' && source.id === input.id);
}

function useUnheard(): ApiInput[] {
  const { zones } = useServer();
  return useInputs().filter((input) => isUnheard(input, zones));
}

/** Beside the word that leads to the inputs. */
export function UnheardFigure() {
  const t = useT();
  const [first] = useUnheard();
  return first ? (
    <i className="cx-unheard-figure" title={t('house.unheard', { input: first.name })}>
      <Bars />
    </i>
  ) : null;
}

/** On Home: what plays, and to listen to it in this room. On a phone as what plays stands there; on a desk in the head, in the place of the tally. */
export function UnheardLines({ zone }: { zone: { id: number; name: string } | null }) {
  const { api } = useServer();
  const t = useT();
  const unheard = useUnheard();
  if (!zone) {
    return null;
  }
  return unheard.map((input) => (
    <button type="button" className="cx-hplay cx-unheard" key={input.id} onClick={() => void api.selectInput(zone.id, input.id)}>
      <span className="cx-hroom-txt">
        <span className="cx-hplay-rooms cx-unheard-lbl mono">
          <Bars />
          {t('browse.sources.unheard')}
        </span>
        <span className="disp cx-hplay-title">{input.name}</span>
        <span className="cx-hroom-track">{t('house.listenIn', { room: zone.name })}</span>
      </span>
      <span className="cx-hplay-pause" aria-hidden="true">
        <SpeakerGlyph size={20} waves />
      </span>
    </button>
  ));
}
