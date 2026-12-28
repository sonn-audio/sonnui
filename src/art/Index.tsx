/**
 * A long listing is an index, not a contact sheet.
 *
 * Three hundred and sixty-two artists were laid out as one flat grid of identical circles, in
 * alphabetical order, with the alphabet nowhere on the page and no way to reach the Ws except to
 * scroll past everything in front of them. Eight hundred albums were the same page with square
 * corners. A record shop prints divider cards, and they are the only reason anyone finds anything in
 * a rack of a thousand sleeves.
 *
 * So the letters are drawn. Each one heads what is filed under it and says how many there are, and a
 * rail of the letters that exist stands beside the page so any of them is one press away. Only the
 * letters that exist — a rail offering `Q` on a page with no Q is a promise the page cannot keep,
 * and a listing that arrives a page at a time (see `Browse`) grows its rail as its rows arrive.
 *
 * It draws a structure that is already there rather than imposing one: `alphabetical` is what decides
 * whether a listing gets an index at all, so a shelf ordered by when things were added keeps the
 * order it was given. What the index does claim is the order of the *letters* — see `group`.
 *
 * The sheet and its rail are drawn here for both kinds of listing: a service's own, which is
 * read whole and filed on this side (`LetterIndex`), and the catalogue's, which the server has
 * already filed and hands over a stretch at a time (`IndexSheet`, from `Catalogue`).
 */
import { useMemo, useRef, useState } from 'react';
import { Tile } from '@/art/Browse';
import type { ContentItem } from '@/api/content';
import { useT } from '@/i18n';
import { captureNameFrom } from '@/shell/nameMorph';

/** Anything that does not begin with a letter, filed at the end where a rack puts it. */
const OTHER = '#';

/** `The National` files under N, `A Rush of Blood to the Head` under R — as in every rack ever built. */
const LEADING = /^(the|a|an|los|las|les)\s+/i;

/** The name a row is filed under: no leading article, no accents — a spelling is not a letter. */
export function fileKey(name: string): string {
  return name
    .replace(LEADING, '')
    .trim()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function letterOf(name: string): string {
  const first = fileKey(name)[0] ?? '';
  return /\p{L}/u.test(first) ? first.toUpperCase() : OTHER;
}

/**
 * Is this listing already in alphabetical order?
 *
 * The index is a reading of a listing, not a re-ordering of one. A shelf that arrives by date — most
 * recently added first — is in an order somebody chose, and cutting it into letters would throw that
 * away and call it tidying. So the page is asked, and only a listing that is already alphabetical on
 * the name it would be filed under gets divider cards.
 *
 * Nearly, not exactly: providers are inconsistent about the leading article and a run of eight
 * hundred rows will always hold a few that sit under the wrong one. Nine in ten in order is an
 * alphabetical listing with some noise in it; anything less is a different order altogether.
 */
export function alphabetical(items: ContentItem[]): boolean {
  if (items.length < 2) {
    return false;
  }
  const keys = items.map((item) => fileKey(item.name));
  let ordered = 0;
  for (let at = 1; at < keys.length; at += 1) {
    if (keys[at - 1]! <= keys[at]!) {
      ordered += 1;
    }
  }
  return ordered / (keys.length - 1) >= 0.9;
}

type Group = { letter: string; rows: ContentItem[] };

/**
 * The rows under each letter, with the letters in order.
 *
 * The order has to be stated here because the listing's own cannot be trusted to be one. Apple Music
 * files `The Blue Foundation` between `Blind Faith` and `Blur` — article stripped — and `The Animals`
 * between `Texas` and `The Basics` — article kept. Both in the same listing. An index that followed
 * that would open a B, close it, open a T inside it and open another T eighty names later, which is
 * not an index, it is a symptom. So the alphabet decides the order of the letters and the listing
 * decides the order inside each one.
 */
function group(items: ContentItem[]): Group[] {
  const byLetter = new Map<string, ContentItem[]>();
  for (const item of items) {
    const letter = letterOf(item.name);
    const pool = byLetter.get(letter);
    if (pool) {
      pool.push(item);
    } else {
      byLetter.set(letter, [item]);
    }
  }
  return [...byLetter.entries()]
    .sort(([a], [b]) => {
      if (a === b) {
        return 0;
      }
      if (a === OTHER || b === OTHER) {
        return a === OTHER ? 1 : -1;
      }
      return a < b ? -1 : 1;
    })
    .map(([letter, rows]) => ({ letter, rows }));
}

/** The place a letter's divider card has on the page. One index is on screen at a time. */
export function letterAnchor(letter: string): string {
  return `cx-letter-${letter}`;
}

/**
 * The rail: the letters that exist, as one control.
 *
 * It was a button a letter, which is twenty-six targets fifteen pixels high — fine under a
 * mouse, not something a thumb can pick one out of. A ruler is not used that way anyway: you put
 * a finger on it and run along it until the page is where you want it. So it is one slider, the
 * way a volume fader is one control and not a hundred buttons: press or drag anywhere on it, or
 * step through it with the arrow keys.
 */
export function LetterRail({
  letters,
  onJump,
}: {
  letters: string[];
  /** `held` when the letter was reached by running along the rail rather than by a press. */
  onJump: (letter: string, held: boolean) => void;
}) {
  const t = useT();
  const [at, setAt] = useState(0);
  const last = useRef<string | null>(null);

  const go = (index: number, held: boolean): void => {
    const letter = letters[index];
    if (letter === undefined) {
      return;
    }
    setAt(index);
    last.current = letter;
    onJump(letter, held);
  };

  /* The letter at the pointer's height, wherever across the rail the finger has drifted. */
  const under = (event: React.PointerEvent<HTMLDivElement>): number => {
    const box = event.currentTarget.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, event.clientY);
    const letter = hit instanceof HTMLElement && event.currentTarget.contains(hit) ? hit.dataset.letter : undefined;
    return letter === undefined ? -1 : letters.indexOf(letter);
  };

  const current = Math.min(at, letters.length - 1);
  return (
    <nav className="cx-index-rail" aria-label={t('letterIndex.jump')}>
      <div
        className="cx-index-ruler mono"
        role="slider"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t('letterIndex.letter')}
        aria-valuemin={0}
        aria-valuemax={letters.length - 1}
        aria-valuenow={current}
        aria-valuetext={letters[current]}
        onPointerDown={(event) => {
          if (event.button !== 0) {
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          go(under(event), false);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
            return;
          }
          const index = under(event);
          if (index >= 0 && letters[index] !== last.current) {
            go(index, true);
          }
        }}
        onKeyDown={(event) => {
          const to =
            event.key === 'ArrowDown'
              ? current + 1
              : event.key === 'ArrowUp'
                ? current - 1
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? letters.length - 1
                    : -1;
          if (to >= 0 && to < letters.length) {
            event.preventDefault();
            go(to, false);
          }
        }}
      >
        {letters.map((letter) => (
          <span key={letter} data-letter={letter}>
            {letter}
          </span>
        ))}
      </div>
    </nav>
  );
}

/**
 * The sheet: a divider card over each letter's rows, and the rail beside them.
 *
 * `letters` is the rail and can be more than the sections that are drawn: a listing that is on
 * the page in part still knows its whole alphabet.
 */
export function IndexSheet({
  sections,
  letters,
  onJump,
}: {
  /** `side`: what stands under a letter in its column, besides how many: an artist's face, pointed at. */
  sections: Array<{ letter: string; count: number; rows: React.ReactNode; side?: React.ReactNode }>;
  letters: string[];
  onJump: (letter: string, held: boolean) => void;
}) {
  return (
    <div className="cx-index">
      <div className="cx-index-body">
        {sections.map(({ letter, count, rows, side }) => (
          <section className="cx-index-sec" key={letter} id={letterAnchor(letter)}>
            {/* The divider card, in a column of its own on a desk: it stays while its letter's rows go
                by, as the cards in a record bin do, and needs no band over them to do it. */}
            <div className="cx-index-head">
              <span className="disp cx-index-letter">{letter}</span>
              <span className="cx-index-rule" />
              <span className="mono cx-index-count">{count}</span>
              {side}
            </div>
            <div className="cx-index-rows">{rows}</div>
          </section>
        ))}
      </div>

      {/* The rail runs the height of the index and sticks to the window, so it is beside the rows
          rather than parked above them. */}
      {letters.length > 1 && <LetterRail letters={letters} onJump={onJump} />}
    </div>
  );
}

export function LetterIndex({
  items,
  returning,
  onOpen,
  onPlay,
}: {
  items: ContentItem[];
  /** The record just come back from: its sleeve lands on that tile. See `coverMorph`. */
  returning: string | null;
  onOpen: (item: ContentItem) => void;
  onPlay: (item: ContentItem) => void;
}) {
  const groups = useMemo(() => group(items), [items]);

  return (
    <IndexSheet
      letters={groups.map(({ letter }) => letter)}
      // A press glides there, so the page is seen to be one list; a finger run along the rail
      // would have every glide cut off by the next, so that goes straight.
      onJump={(letter, held) =>
        document
          .getElementById(letterAnchor(letter))
          ?.scrollIntoView({ behavior: held ? 'auto' : 'smooth', block: 'start' })
      }
      sections={groups.map(({ letter, rows }) => ({
        letter,
        count: rows.length,
        rows: (
          <div className="cx-grid">
            {rows.map((row, index) => (
              <Tile
                key={row.id}
                item={row}
                index={index}
                anchor={row.id === returning}
                onOpen={() => onOpen(row)}
                onPlay={() => onPlay(row)}
              />
            ))}
          </div>
        ),
      }))}
    />
  );
}

/**
 * The artists as a page of names: set in the display face one after another, as a bill of who
 * plays, rather than a grid of circles most of which are a silhouette. Pointing at a name lights it
 * and quiets the rest, and its face comes up in the letter's column (`onFace`); a press opens it,
 * the face flying there.
 */
export function NameWall({
  items,
  at,
  onFace,
  onOpen,
}: {
  items: ContentItem[];
  /** Where the first of them stands in the whole list, which keeps a name's key its own. */
  at: number;
  onFace: (item: ContentItem | null) => void;
  onOpen: (item: ContentItem, from: HTMLElement | null) => void;
}) {
  return (
    <div className="cx-names" onPointerLeave={() => onFace(null)}>
      {items.map((item, index) => (
        <button
          type="button"
          key={`${at + index}:${item.id}`}
          className="disp cx-name"
          onPointerEnter={() => onFace(item)}
          onFocus={() => onFace(item)}
          onClick={(event) => {
            captureNameFrom(event.currentTarget);
            onOpen(item, document.querySelector<HTMLElement>('.cx-index-face'));
          }}
        >
          <Billed name={item.name} />
        </button>
      ))}
    </div>
  );
}

/**
 * A name as the bill sets it: a leading article small and quiet, so the name reads from the word
 * it is filed under — `the Animals` stands under A, and says why.
 */
function Billed({ name }: { name: string }) {
  const article = LEADING.exec(name);
  if (!article || article[0].length >= name.length) {
    return <>{name}</>;
  }
  return (
    <>
      <span className="cx-name-art">{article[1]}</span> {name.slice(article[0].length)}
    </>
  );
}
