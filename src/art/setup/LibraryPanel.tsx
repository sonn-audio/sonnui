/**
 * The library, in the settings panel: this server's own music folder and the shares on the network
 * mounted into it, each with what it holds; read through again with Rescan, and another share added
 * at the foot. The folder opens to put music in and look through it; a share opens to change its
 * details, look through it, or take it out (`LibraryParts`).
 *
 * Opened from the Library row of Music's sources (`SourcesSetup`). It reads the library again every
 * little while, faster while the server is reading, so the counts grow as a share is read.
 */
import { useCallback, useEffect, useState } from 'react';
import type { LibraryShare, LibraryStatus } from '@/api/client';
import { SignIn, refused } from '@/art/FirstMusic';
import { FolderGlyph } from '@/art/glyphs';
import { Btn, Group, Item, Note, SettingsPanel, SubPage } from '@/art/settings/Panel';
import { Holdings, ShareForm, Upload } from '@/art/setup/LibraryParts';
import { Act, Acts, Row } from '@/art/setup/parts';
import { useApi } from '@/state/ServerContext';

const READING_MS = 3000;
const RESTING_MS = 15_000;

type Counts = Pick<LibraryStatus, 'trackCount' | 'albumCount' | 'artistCount'>;

/** What a part of the library holds, in a line; null when it holds nothing. */
export function holds(counts: Counts | null | undefined): string | null {
  const tracks = counts?.trackCount ?? 0;
  if (tracks <= 0) return null;
  const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
  return [plural(tracks, 'track'), plural(counts?.albumCount ?? 0, 'album'), plural(counts?.artistCount ?? 0, 'artist')].join(' · ');
}

function moment(at: number | null | undefined): string | null {
  if (!at) return null;
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString() ? `at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : date.toLocaleDateString();
}

export function LibraryPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi();
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  const [shares, setShares] = useState<LibraryShare[] | null>(null);
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [away, setAway] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  /* The page open over the list: the folder (`local`) or a share's id. */
  const [page, setPage] = useState<string | null>(null);
  const [stamp, setStamp] = useState(0);

  const read = useCallback(async (): Promise<void> => {
    const [nextStatus, nextShares, conditions] = await Promise.all([api.libraryStatus().catch(() => null), api.libraryShares().catch(() => null), api.conditions().catch(() => [])]);
    if (nextStatus) setStatus(nextStatus);
    if (nextShares) {
      setShares(nextShares);
      const each = await Promise.all(nextShares.map(async (share) => [share.id, await api.shareStatus(share.id).catch(() => ({}))] as const));
      setCounts(Object.fromEntries(each));
    }
    setAway(new Map(conditions.filter((entry) => entry.kind === 'share').map((entry) => [entry.id, entry.detail ?? ''])));
  }, [api]);

  useEffect(() => {
    if (!open) return;
    setSaid(null);
    setAsking(null);
    setAdded(null);
    setPage(null);
    void read();
  }, [open, read]);

  const reading = status?.status === 1;
  useEffect(() => {
    if (!open) return undefined;
    const every = window.setInterval(() => void read(), reading ? READING_MS : RESTING_MS);
    return () => window.clearInterval(every);
  }, [open, reading, read]);

  const act = async (key: string, does: () => Promise<void>): Promise<void> => {
    setBusy(key);
    setSaid(null);
    try {
      await does();
      await read();
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(null);
    }
  };

  const state =
    status === null
      ? null
      : reading
        ? { text: 'Reading your music…', ok: false }
        : away.size > 0
          ? { text: away.size === 1 ? 'A share cannot be reached' : `${away.size} shares cannot be reached`, ok: false }
          : { text: status.lastScanAt ? `Read through ${moment(status.lastScanAt)}` : 'In your music', ok: true };
  /* The folder's own: the whole library less what the shares hold. */
  const sharesHold = Object.values(counts).reduce((sum, entry) => sum + (entry.trackCount ?? 0), 0);
  const own = status ? { trackCount: Math.max(0, (status.trackCount ?? 0) - sharesHold), albumCount: null, artistCount: null } : null;
  const ownWords = shares && shares.length > 0 ? (own?.trackCount ? `${own.trackCount} track${own.trackCount === 1 ? '' : 's'}` : null) : holds(status);
  const opened = page && page !== 'local' ? (shares?.find((share) => share.id === page) ?? null) : null;
  const whereOf = (share: LibraryShare): string => `//${share.server}/${share.folder.replace(/^\//, '')}`;
  /* After a change, the counts and what the pages list. */
  const changed = (): void => {
    setStamp((n) => n + 1);
    void read();
  };

  return (
    <SettingsPanel
      open={open}
      onClose={onClose}
      label="Library"
      mark={<FolderGlyph size={22} />}
      title="Library"
      state={state}
      acts={
        <Btn quiet onClick={() => void act('rescan', () => api.rescanLibrary())} busy={busy === 'rescan' || reading} disabled={busy !== null || reading}>
          Rescan
        </Btn>
      }
    >
      <div className="cx-sx-turn" key={page ?? 'list'}>
        {page === 'local' ? (
          <SubPage back={() => setPage(null)} backTo="Library" title="This server's folder" lead="Music kept on this server itself. It also opens over the network drive, under Server.">
            <Upload done={changed} />
            <Holdings storageId="local" stamp={stamp} changed={changed} />
          </SubPage>
        ) : opened ? (
          <SubPage
            back={() => setPage(null)}
            backTo="Library"
            title={opened.name || whereOf(opened)}
            lead={away.has(opened.id) ? `It cannot be reached now: ${away.get(opened.id) || 'the server gives no reason'}.` : whereOf(opened)}
          >
            <ShareForm share={opened} saved={changed} />
            <Holdings storageId={opened.id} stamp={stamp} changed={changed} />
            <Group label="Remove">
              <Row
                name="Take it out of the library"
                note={asking === opened.id ? 'Its music leaves the library; the share itself and its files are not touched.' : 'the share stays as it is on the network'}
                act={
                  asking === opened.id ? (
                    <Acts>
                      <Act
                        onClick={() =>
                          void act(opened.id, async () => {
                            await api.removeShare(opened.id);
                            setAsking(null);
                            setPage(null);
                          })
                        }
                        busy={busy === opened.id}
                      >
                        Remove
                      </Act>
                      <Act onClick={() => setAsking(null)}>keep</Act>
                    </Acts>
                  ) : (
                    <Act onClick={() => setAsking(opened.id)}>Remove</Act>
                  )
                }
              />
              <Note text={said} alert />
            </Group>
          </SubPage>
        ) : (
          <>
            <span className="cx-sx-lbl">In your library</span>
            <Item name="This server's folder" desc={ownWords ?? 'Empty. Open it to put music in.'} onOpen={() => setPage('local')} />
            {shares?.map((share) => {
              const gone = away.has(share.id);
              const words = gone ? `Cannot be reached · ${away.get(share.id) || whereOf(share)}` : (holds(counts[share.id]) ?? (reading ? 'Being read' : 'Not read yet: press Rescan'));
              return <Item key={share.id} name={share.name || whereOf(share)} desc={words} onOpen={() => setPage(share.id)} />;
            })}
            <Note text={said} alert />
            {added && <Note text={`${added} is in your library. It is read in the background.`} />}
            <span className="cx-sx-lbl">A share on your network</span>
            {adding ? (
              <Item name="Where it is" desc="A folder shared on your network, like //nas/music. Its music joins your library.">
                <SignIn
                  id="share"
                  name="Network share"
                  onIn={(as) => {
                    setAdded(as);
                    setAdding(false);
                    void read();
                  }}
                />
              </Item>
            ) : (
              <Item name={shares?.length ? 'Another share' : 'Add a share'} desc="A folder on a NAS or a computer, like //nas/music." control={<Btn onClick={() => setAdding(true)}>Add</Btn>} />
            )}
          </>
        )}
      </div>
    </SettingsPanel>
  );
}
