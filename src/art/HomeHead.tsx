/**
 * The head of Home on a desk: its pages as words, and at the other end what sounds elsewhere in the house.
 *
 * The first is what plays here, which is the player (`Stage`), and the others what to put on (`Listen`): so what you
 * hear and what you could hear stand beside each other, and neither shows the other again. In a quiet room the first
 * word is dimmed and keeps its place, so that none of the others moves when the music stops. It stands over the pages and not in them, so it holds still while they change.
 */
import { locale, useT } from '@/i18n';
import { partOfDay } from '@/art/Stage';
import { UnheardLines } from '@/art/Unheard';
import type { HomeRow } from '@/art/Listen';
import type { ApiZoneState } from '@/api/types';

export type HomeWord = 'playing' | HomeRow;

/** A music in another room. */
export type Elsewhere = { key: string; room: string; title: string; go: () => void };

/** How many of the other musics are named at the head; on a narrow page one (`app.css`). */
const ELSE = 2;

export function HomeHead({
  zone,
  words,
  at,
  quiet,
  onAt,
  elsewhere,
  onRooms,
}: {
  zone: ApiZoneState | null;
  words: HomeWord[];
  at: HomeWord;
  /** Nothing plays here. */
  quiet: boolean;
  onAt: (word: HomeWord) => void;
  elsewhere: Elsewhere[];
  /** To the whole house, under the room's name. */
  onRooms: () => void;
}) {
  const t = useT();
  const word = (each: HomeWord): string =>
    each === 'playing' ? t('shell.bar.nowPlaying') : each === 'now' ? t(`forNow.for.${partOfDay()}`) : each === 'kept' ? t('house.keptHere') : t('house.lately');
  return (
    <header className="cx-listen-head">
      <nav className="cx-listen-words">
        {words.map((each) => (
          <button
            type="button"
            className="cx-listen-word disp"
            key={each}
            data-on={each === at || undefined}
            disabled={each === 'playing' && quiet && at !== 'playing'}
            aria-current={each === at ? 'page' : undefined}
            onClick={() => each !== at && onAt(each)}
          >
            {word(each)}
          </button>
        ))}
      </nav>
      <div className="cx-home-head-far">
        <UnheardLines zone={zone} />
        {elsewhere.slice(0, ELSE).map((other) => (
          <button type="button" className="cx-listen-else" key={other.key} onClick={other.go} title={t('channels.goTo', { room: other.room })}>
            <span>{other.room}</span>
            <span>{other.title}</span>
          </button>
        ))}
        {/* Every music is counted: one that is not named is in the figure, which opens on them all. */}
        {elsewhere.length > 1 && (
          <button type="button" className="cx-listen-rest" data-rooms-door data-few={elsewhere.length === ELSE || undefined} onClick={onRooms} aria-label={t('channels.allRooms')}>
            <span>+{elsewhere.length - ELSE}</span>
            <span>+{elsewhere.length - 1}</span>
          </button>
        )}
        {elsewhere.length === 0 && (
          <span className="cx-home-lbl mono" data-dim>
            {new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
        )}
      </div>
    </header>
  );
}
