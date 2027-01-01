/**
 * Where the house's own files are: over the albums in Collection's `files`, for an admin.
 *
 * This server's folder and every share stand side by side, each by the sleeves it holds and how much that is.
 * Pressed, one narrows the albums under it to its own and shows what can be done with it: music is put in the
 * folder, a share's details are changed or it is taken out. The folder itself is fixed; there is nothing to
 * set about it. Adding a share is the one thing that has a panel (`LibraryPanel`).
 *
 * Music can be dropped anywhere on the page, folders and all: it lands on this server as over the network drive.
 *
 * The library is read again every little while, faster while the server reads, so the counts grow as it goes.
 * When it is done the catalogue is asked to read it too, and the albums under this follow.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibraryShare, LibraryStatus } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { itemCoverCss } from '@/art/cover';
import { ShareForm } from '@/art/setup/ShareForm';
import { t, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

const READING_MS = 3000;
const RESTING_MS = 15_000;
/** As many sleeves as stand side by side in a place. */
const SLEEVES = 4;
/** This server's folder, as the library names it. */
const LOCAL = 'local';

type Counts = Pick<LibraryStatus, 'trackCount' | 'albumCount' | 'artistCount'>;

/** What a part of the library holds, in a line; null when it holds nothing. */
export function holds(counts: Counts | null | undefined): string | null {
  const tracks = counts?.trackCount ?? 0;
  if (tracks <= 0) return null;
  return [t('files.albums', { count: counts?.albumCount ?? 0 }), t('files.artists', { count: counts?.artistCount ?? 0 }), t('files.tracks', { count: tracks })].join(' · ');
}

/** When the library was last read through. */
function readThrough(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return t('files.readJustNow');
  if (minutes < 60) return t('files.readMinAgo', { minutes });
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString()
    ? t('files.readAt', { time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })
    : t('files.readOn', { date: date.toLocaleDateString() });
}

const whereOf = (share: LibraryShare): string => `//${share.server}/${share.folder.replace(/^\//, '')}`;

type Read = {
  status: LibraryStatus | null;
  shares: LibraryShare[];
  held: Record<string, { counts: Counts | null; covers: string[] }>;
  /** The shares that cannot be reached, each with why. */
  away: Map<string, string>;
};

/** `revision` has it read again: a share was added in the panel, or the catalogue moved. */
function usePlaces(revision: number): { read: Read | null; again: () => Promise<void>; reading: boolean } {
  const api = useApi();
  const [read, setRead] = useState<Read | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const again = useCallback(async (): Promise<void> => {
    const [status, shares, conditions] = await Promise.all([api.libraryStatus().catch(() => null), api.libraryShares().catch(() => null), api.conditions().catch(() => [])]);
    const ids = [LOCAL, ...(shares ?? []).map(({ id }) => id)];
    const held = await Promise.all(
      ids.map(async (id) => {
        const [counts, covers] = await Promise.all([api.shareStatus(id).catch(() => null), api.shareCovers(id, SLEEVES).catch(() => [])]);
        return [id, { counts, covers }] as const;
      }),
    );
    if (!live.current) return;
    setRead((was) => ({
      status: status ?? was?.status ?? null,
      shares: shares ?? was?.shares ?? [],
      held: Object.fromEntries(held),
      away: new Map(conditions.filter((entry) => entry.kind === 'share').map((entry) => [entry.id, entry.detail ?? ''])),
    }));
  }, [api]);
  useEffect(() => void again(), [again, revision]);

  const reading = read?.status?.status === 1;
  useEffect(() => {
    const every = window.setInterval(() => void again(), reading ? READING_MS : RESTING_MS);
    return () => window.clearInterval(every);
  }, [again, reading]);

  const was = useRef(reading);
  useEffect(() => {
    if (was.current && !reading) void api.refreshCatalogue().catch(() => undefined);
    was.current = reading;
  }, [api, reading]);
  return { read, again, reading };
}

export function Files({ place, onPlace, onAddShare, revision }: { /** The one the albums are narrowed to. */ place: string | null; onPlace: (place: string | null) => void; onAddShare: () => void; revision: number }) {
  const api = useApi();
  const t = useT();
  const { read, again, reading } = usePlaces(revision);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const upload = useUpload(() => void again());
  const share = read?.shares.find(({ id }) => id === place);

  /* Taken out, here or elsewhere: there is nothing left to narrow to. */
  const lost = read !== null && place !== null && place !== LOCAL && !share;
  useEffect(() => {
    if (lost) onPlace(null);
  }, [lost, onPlace]);

  const rescan = (): void => {
    setBusy(true);
    setSaid(null);
    api
      .rescanLibrary()
      .then(again, (err: unknown) => setSaid(refused(err)))
      .finally(() => setBusy(false));
  };

  if (!read) return <div className="cx-files" data-waiting="" />;
  const { status, shares, held, away } = read;
  const press = (id: string) => () => {
    setSaid(null);
    onPlace(place === id ? null : id);
  };
  return (
    <section className="cx-files" aria-label={t('files.places')}>
      <header className="cx-files-head mono">
        <span className="cx-home-lbl">{t('files.places')}</span>
        <span className="cx-files-read" role="status">
          {reading ? t('files.reading') : status?.lastScanAt ? readThrough(status.lastScanAt) : ''}
          {!reading && (
            <button type="button" onClick={rescan} disabled={busy}>
              {t('files.rescan')}
            </button>
          )}
        </span>
      </header>
      <div className="cx-files-places">
        <Place name={t('files.folder')} words={holds(held[LOCAL]?.counts) ?? t('files.folderEmpty')} covers={held[LOCAL]?.covers} on={place === LOCAL} onPress={press(LOCAL)} />
        {shares.map((one) => (
          <Place
            key={one.id}
            name={one.name || whereOf(one)}
            words={away.has(one.id) ? t('files.cannotReach') : (holds(held[one.id]?.counts) ?? t(reading ? 'files.beingRead' : 'files.nothingRead'))}
            covers={held[one.id]?.covers}
            away={away.has(one.id)}
            on={place === one.id}
            onPress={press(one.id)}
          />
        ))}
        <button type="button" className="cx-files-add" onClick={onAddShare}>
          <span className="cx-files-plus" aria-hidden="true" />
          <span className="cx-files-name">{t('files.addShare')}</span>
          <span className="cx-files-words">{t('files.addShareWords')}</span>
        </button>
      </div>

      {place === LOCAL && <PutIn upload={upload} />}
      {share && <Share key={share.id} share={share} away={away.get(share.id)} onChanged={() => void again()} />}
      {place !== LOCAL && upload.said && <p className="cx-files-said">{upload.said}</p>}
      {said && (
        <p className="cx-files-said" role="alert">
          {said}
        </p>
      )}
      {upload.going && (
        <div className="cx-files-going" role="status">
          <span>{t('files.sending', { at: upload.going.at, of: upload.going.of })}</span>
          <i style={{ scale: `${upload.going.at / upload.going.of} 1` }} />
        </div>
      )}
      {upload.over && (
        <div className="cx-files-over" aria-hidden="true">
          <span className="disp">{t('files.letGo')}</span>
        </div>
      )}
    </section>
  );
}

/** One place: the first of its sleeves in a row, and what it holds. */
function Place({ name, words, covers = [], away = false, on, onPress }: { name: string; words: string; covers?: string[] | undefined; away?: boolean; on: boolean; onPress: () => void }) {
  return (
    <button type="button" className="cx-files-place" aria-pressed={on} data-on={on || undefined} data-away={away || undefined} onClick={onPress}>
      <span className="cx-files-sleeves" aria-hidden="true">
        {Array.from({ length: SLEEVES }, (_, at) => (
          <i key={at} style={covers[at] ? { backgroundImage: itemCoverCss(covers[at]) } : undefined} />
        ))}
      </span>
      <span className="cx-files-name">{name}</span>
      <span className="cx-files-words">{words}</span>
    </button>
  );
}

/** Music into this server's folder: the ways to pick it, where it can also be dropped. */
function PutIn({ upload }: { upload: Upload }) {
  const t = useT();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const picked = (input: HTMLInputElement): void => {
    const list = [...(input.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
    input.value = '';
    void upload.send(list);
  };
  return (
    <div className="cx-files-open">
      <p>{t('files.dropHere')}</p>
      <div className="cx-files-acts mono">
        <button type="button" onClick={() => files.current?.click()} disabled={upload.going !== null}>
          {t('files.pickFiles')}
        </button>
        <button type="button" onClick={() => folder.current?.click()} disabled={upload.going !== null}>
          {t('files.pickFolder')}
        </button>
      </div>
      {upload.said && (
        <p className="cx-files-said" role="status">
          {upload.said}
        </p>
      )}
      <input ref={files} type="file" multiple accept="audio/*,.flac,.m4a,.m4b" hidden onChange={(event) => picked(event.currentTarget)} />
      <input ref={folder} type="file" hidden onChange={(event) => picked(event.currentTarget)} {...{ webkitdirectory: '' }} />
    </div>
  );
}

/** A share: where it is, its details to change, and the way out of the library. */
function Share({ share, away, onChanged }: { share: LibraryShare; /** Why it cannot be reached; undefined when it can. */ away: string | undefined; onChanged: () => void }) {
  const api = useApi();
  const t = useT();
  const [changing, setChanging] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const takeOut = (): void => {
    setBusy(true);
    api.removeShare(share.id).then(
      () => {
        onChanged();
        void api.refreshCatalogue().catch(() => undefined);
      },
      (err: unknown) => {
        setBusy(false);
        setSaid(refused(err));
      },
    );
  };
  return (
    <div className="cx-files-open">
      <p>{away === undefined ? whereOf(share) : t('files.unreachable', { where: whereOf(share), reason: away || t('files.noReason') })}</p>
      {asking ? (
        <>
          <p>{t('files.takeOutAsking')}</p>
          <div className="cx-files-acts mono">
            <button type="button" onClick={takeOut} disabled={busy}>
              {t('files.takeOut')}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={busy}>
              {t('files.keep')}
            </button>
          </div>
        </>
      ) : (
        <div className="cx-files-acts mono">
          <button type="button" aria-expanded={changing} onClick={() => setChanging(!changing)}>
            {t(changing ? 'files.close' : 'files.change')}
          </button>
          <button type="button" onClick={() => setAsking(true)}>
            {t('files.takeOut')}
          </button>
        </div>
      )}
      {changing && !asking && (
        <div className="cx-files-form">
          <ShareForm share={share} saved={onChanged} />
        </div>
      )}
      {said && (
        <p className="cx-files-said" role="alert">
          {said}
        </p>
      )}
    </div>
  );
}

// --- music put in from the browser -------------------------------------------

/** What the library takes in, as the server's list has it (libraryAudioFiles). */
const AUDIO = /\.(mp3|flac|m4a|m4b|mp4|aac|ogg|wav)$/i;

type Picked = { file: File; path: string };
type Upload = { going: { at: number; of: number } | null; said: string | null; /** Files are held over the page. */ over: boolean; send: (picked: Picked[]) => Promise<void> };

/** What a drop holds, folders walked: each file with its path inside what was dropped. */
async function dropped(data: DataTransfer): Promise<Picked[]> {
  const found: Picked[] = [];
  const walk = async (entry: FileSystemEntry, under: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((done, fail) => (entry as FileSystemFileEntry).file(done, fail));
      found.push({ file, path: `${under}${file.name}` });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // A folder is read in batches until one comes back empty.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));
      if (batch.length === 0) break;
      for (const inner of batch) await walk(inner, `${under}${entry.name}/`);
    }
  };
  // Read at once: the drop is empty again after the first wait.
  const plain = [...data.files];
  const entries = [...data.items].map((item) => item.webkitGetAsEntry()).filter((entry): entry is FileSystemEntry => entry !== null);
  if (entries.length === 0) return plain.map((file) => ({ file, path: file.name }));
  for (const entry of entries) await walk(entry, '');
  return found;
}

/** Sends music to this server's folder, and takes what is dropped on the page while it is open. */
function useUpload(done: () => void): Upload {
  const api = useApi();
  const t = useT();
  const [going, setGoing] = useState<Upload['going']>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const sending = useRef(false);

  const send = async (picked: Picked[]): Promise<void> => {
    if (sending.current || picked.length === 0) return;
    const music = picked.filter((entry) => AUDIO.test(entry.file.name));
    const left = picked.length - music.length;
    setSaid(null);
    if (music.length === 0) {
      setSaid(t('files.noMusic'));
      return;
    }
    sending.current = true;
    try {
      for (const [at, entry] of music.entries()) {
        setGoing({ at: at + 1, of: music.length });
        await api.uploadToLibrary(entry.file, entry.path.replace(/\\/g, '/').replace(/^\/+/, '') || entry.file.name);
      }
      const sent = t('files.files', { count: music.length });
      setSaid(left ? t('files.uploadedLeftOut', { files: sent, left: t('files.files', { count: left }) }) : t('files.uploaded', { files: sent }));
      done();
    } catch (err) {
      setSaid(refused(err));
    } finally {
      sending.current = false;
      setGoing(null);
    }
  };
  const latest = useRef(send);
  latest.current = send;

  useEffect(() => {
    const isFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false;
    const onOver = (event: DragEvent): void => {
      if (!isFiles(event)) return;
      event.preventDefault();
      setOver(!sending.current);
    };
    /* Out of the window; from one part of the page to another goes on. */
    const onLeave = (event: DragEvent): void => {
      if (!event.relatedTarget) setOver(false);
    };
    const onDrop = (event: DragEvent): void => {
      if (!isFiles(event) || !event.dataTransfer) return;
      event.preventDefault();
      setOver(false);
      if (!sending.current) void dropped(event.dataTransfer).then((picked) => latest.current(picked), (err: unknown) => setSaid(refused(err)));
    };
    document.addEventListener('dragover', onOver);
    document.addEventListener('dragleave', onLeave);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragover', onOver);
      document.removeEventListener('dragleave', onLeave);
      document.removeEventListener('drop', onDrop);
    };
  }, []);
  return { going, said, over, send };
}
