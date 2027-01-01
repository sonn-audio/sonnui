/**
 * "UI", behind the name: what this is of Sonn.
 *
 * Two strokes and not two letters, so the splash can write them (`Intro`). They run through the middle of the
 * font's own U and I and are as heavy, in thousandths of the type size, so they stand beside "Sonn" as its type.
 */
export function UiWord() {
  return (
    <svg className="sonn-ui" viewBox="94 -700 684 707" aria-hidden="true">
      <path pathLength={1} d="M120.5 -700 V-214 C120.5 -94 198 -19.5 326 -19.5 S531.5 -94 531.5 -214 V-700" />
      <path pathLength={1} d="M751.5 -700 V0" />
    </svg>
  );
}
