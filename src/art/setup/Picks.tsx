/** An answer to one of the setup's questions, as the first run asks them, and the arrow that takes it. */

/** The way forward: here, and after the word that takes a step in configure (`Configure`). */
export function Arrow({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/**
 * The answers side by side, each a title, a line on what it means, and what comes after it. One
 * answer alone is the way on rather than a choice: it stands lit, its arrow after its title.
 */
export function Picks({ picks, busy, settled }: { picks: { id: string; name: string; say: string; next: string; pick: () => void }[]; busy: boolean; settled: () => boolean }) {
  return (
    <div className="cx-first-picks" data-one={picks.length === 1 || undefined} data-three={picks.length === 3 || undefined}>
      {picks.map((item) => (
        <button type="button" className="cx-first-pick" key={item.id} onClick={() => settled() && item.pick()} disabled={busy}>
          <b>
            {item.name}
            <Arrow />
          </b>
          <span>{item.say}</span>
          <small className="mono">{item.next}</small>
        </button>
      ))}
    </div>
  );
}
