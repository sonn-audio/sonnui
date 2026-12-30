import { splitTitle } from '@/lib/title';

/** A song's name, with which edition of it this is small behind it: the same in every list. */
export function SongName({ title }: { title: string }) {
  const { main, tags } = splitTitle(title);
  return (
    <>
      {main}
      {tags.length > 0 && <small className="cx-edition mono">{tags.join(' · ')}</small>}
    </>
  );
}
