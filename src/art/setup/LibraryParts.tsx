/**
 * The pages of the library's panel (`LibraryPanel`): what a part of it holds, to look through and
 * delete from (`Holdings`); music put in this server's folder from the browser (`Upload`); and a
 * share's details, changed in place (`ShareForm`).
 */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { LibraryEntry, LibraryKind, LibraryShare } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { Btn, Group } from '@/art/settings/Panel';
import { Act, Acts, Choose, Row, Said, Toggle } from '@/art/setup/parts';
import { useApi } from '@/state/ServerContext';

const PAGE = 50;

const KINDS: { value: LibraryKind; label: string }[] = [
  { value: 'albums', label: 'Albums' },
  { value: 'artists', label: 'Artists' },
  { value: 'tracks', label: 'Tracks' },
];

/** What the library takes in, as the server's list has it (libraryAudioFiles). */
const AUDIO = /\.(mp3|flac|m4a|m4b|mp4|aac|ogg|wav)$/i;

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function length(seconds: number | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds)) return null;
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

// --- what a part holds ------------------------------------------------------

/**
 * A part of the library, page by page: its albums, artists or tracks, found by a word. Deleting
 * deletes the files on disk, so each asks first and says how much goes.
 */
export function Holdings({ storageId, changed, stamp }: { storageId: string; changed: () => void; stamp: number }) {
  const api = useApi();
  const [kind, setKind] = useState<LibraryKind>('albums');
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<LibraryEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    const later = window.setTimeout(() => setQuery(typed.trim()), 250);
    return () => window.clearTimeout(later);
  }, [typed]);

  useEffect(() => {
    let live = true;
    setSaid(null);
    setAsking(null);
    api
      .browseLibrary({ kind, storageId, q: query, limit: PAGE })
      .then((page) => {
        if (!live) return;
        setItems(page.items ?? []);
        setTotal(page.total ?? 0);
        setMore(!query && (page.items?.length ?? 0) < (page.total ?? 0));
      })
      .catch((err: unknown) => {
        if (!live) return;
        setItems([]);
        setSaid(refused(err));
      });
    return () => {
      live = false;
    };
  }, [api, kind, storageId, query, stamp, again]);

  const next = async (): Promise<void> => {
    if (!items) return;
    setBusy('more');
    try {
      const page = await api.browseLibrary({ kind, storageId, offset: items.length, limit: PAGE });
      const all = [...items, ...(page.items ?? [])];
      setItems(all);
      setMore(all.length < (page.total ?? 0));
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(null);
    }
  };

  const key = (item: LibraryEntry): string => (kind === 'tracks' ? (item.audiopath ?? item.id) : item.id);
  const remove = async (item: LibraryEntry): Promise<void> => {
    setBusy(key(item));
    setSaid(null);
    try {
      await api.deleteFromLibrary(kind, item);
      setAsking(null);
      setAgain((n) => n + 1);
      changed();
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setBusy(null);
    }
  };

  const noun = kind === 'albums' ? 'album' : kind === 'artists' ? 'artist' : 'track';
  return (
    <>
      <div className="cx-sx-find">
        <Choose options={KINDS} value={kind} onPick={setKind} />
        <input
          className="cx-sx-input"
          data-prose
          type="search"
          aria-label={`Find ${kind}`}
          placeholder={`Find ${kind === 'albums' ? 'an album' : kind === 'artists' ? 'an artist' : 'a track'}`}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      <Group label={items === null ? kind : query ? `${plural(items.length, noun)} found` : plural(total, noun)}>
        {items === null && <Row name="Loading" />}
        {items?.length === 0 && <Row name={query ? `Nothing found for “${query}”` : 'Nothing here yet'} />}
        {items?.map((item) => {
          const at = key(item);
          const tracks = kind === 'tracks' ? 1 : (item.items ?? 0);
          const meta = kind === 'tracks' ? [item.artist, item.album, length(item.duration)].filter(Boolean).join(' · ') : plural(tracks, 'track');
          return (
            <Row
              key={at}
              name={item.name || 'Without a name'}
              note={asking === at ? `Delete ${tracks === 1 ? 'its file' : `its ${plural(tracks, 'file')}`} from the disk? They do not come back.` : meta}
              act={
                asking === at ? (
                  <Acts>
                    <Act onClick={() => void remove(item)} busy={busy === at}>
                      Delete
                    </Act>
                    <Act onClick={() => setAsking(null)}>keep</Act>
                  </Acts>
                ) : (
                  <Act onClick={() => setAsking(at)} disabled={busy !== null}>
                    Delete
                  </Act>
                )
              }
            />
          );
        })}
        {more && (
          <Row
            name={`${plural(items?.length ?? 0, noun)} of ${total}`}
            act={
              <Act onClick={() => void next()} busy={busy === 'more'}>
                More
              </Act>
            }
          />
        )}
        <Said text={said} />
      </Group>
    </>
  );
}

// --- music put in from the browser -------------------------------------------

type Picked = { file: File; path: string };

/** What a drop holds, folders walked: each file with its path inside what was dropped. */
async function dropped(event: DragEvent): Promise<Picked[]> {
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
  const entries = [...event.dataTransfer.items].map((item) => item.webkitGetAsEntry()).filter((entry): entry is FileSystemEntry => entry !== null);
  if (entries.length === 0) return [...event.dataTransfer.files].map((file) => ({ file, path: file.name }));
  for (const entry of entries) await walk(entry, '');
  return found;
}

/**
 * Music put in this server's folder: files or a whole folder, picked or dropped, landing on disk
 * with their folders as they are, as over the network drive. What is no music is left out.
 */
export function Upload({ done }: { done: () => void }) {
  const api = useApi();
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [going, setGoing] = useState<{ at: number; of: number } | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const send = async (picked: Picked[]): Promise<void> => {
    const music = picked.filter((entry) => AUDIO.test(entry.file.name));
    const left = picked.length - music.length;
    setSaid(null);
    if (music.length === 0) {
      setSaid(picked.length ? 'None of that is music the library takes: mp3, flac, m4a, aac, ogg or wav.' : null);
      return;
    }
    try {
      for (const [at, entry] of music.entries()) {
        setGoing({ at: at + 1, of: music.length });
        await api.uploadToLibrary(entry.file, entry.path.replace(/\\/g, '/').replace(/^\/+/, '') || entry.file.name);
      }
      setSaid(`${plural(music.length, 'file')} in your library${left ? `; ${plural(left, 'file')} that are no music left out` : ''}. It is read in the background.`);
      done();
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setGoing(null);
    }
  };

  const picked = (input: HTMLInputElement | null): void => {
    const list = [...(input?.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
    if (input) input.value = '';
    void send(list);
  };

  return (
    <Group label="Put music in">
      <div
        className="cx-sx-drop"
        data-over={over || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          if (going) return;
          void dropped(event).then(send, (err: unknown) => setSaid(refused(err)));
        }}
      >
        <Row
          name={going ? `Sending ${going.at} of ${going.of}` : 'Files or a folder'}
          note={going ? 'keep this page open until it is done' : 'drop them here, or pick them; folders stay as they are'}
          act={
            <Acts>
              <Act onClick={() => files.current?.click()} disabled={going !== null}>
                Files
              </Act>
              <Act onClick={() => folder.current?.click()} disabled={going !== null}>
                Folder
              </Act>
            </Acts>
          }
        />
        <input ref={files} type="file" multiple accept="audio/*,.flac,.m4a,.m4b" hidden onChange={(event) => picked(event.currentTarget)} />
        <input ref={folder} type="file" hidden onChange={(event) => picked(event.currentTarget)} {...{ webkitdirectory: '' }} />
      </div>
      <Said text={said} />
    </Group>
  );
}

// --- a share's details -------------------------------------------------------

/**
 * A share's details as one form, saved together: a mount is replaced whole, and the server puts
 * the old one back when the new details do not mount. The password is never shown; empty keeps it.
 */
export function ShareForm({ share, saved }: { share: LibraryShare; saved: () => void }) {
  const api = useApi();
  const [name, setName] = useState(share.name);
  const [address, setAddress] = useState(`//${share.server}/${share.folder.replace(/^\//, '')}`);
  const [guest, setGuest] = useState(share.guest === true);
  const [username, setUsername] = useState(share.username ?? '');
  const [password, setPassword] = useState('');
  const [options, setOptions] = useState(share.options ?? '');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);

  const changed =
    name.trim() !== share.name ||
    address.trim() !== `//${share.server}/${share.folder.replace(/^\//, '')}` ||
    guest !== (share.guest === true) ||
    username.trim() !== (share.username ?? '') ||
    password !== '' ||
    options.trim() !== (share.options ?? '');

  const send = async (): Promise<void> => {
    const plain = address.trim().replace(/^smb:/i, '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    const at = plain.indexOf('/');
    if (at <= 0 || at === plain.length - 1) {
      setSaid({ text: 'Give the share as the computer and the folder on it, like //nas/music.', ok: false });
      return;
    }
    setBusy(true);
    setSaid(null);
    try {
      await api.updateShare(share.id, {
        name:
          name.trim() ||
          plain
            .slice(at + 1)
            .split('/')
            .pop() ||
          share.name,
        server: plain.slice(0, at),
        folder: plain.slice(at + 1),
        guest,
        ...(guest ? {} : { username: username.trim(), ...(password ? { password } : {}) }),
        options: options.trim(),
      });
      setPassword('');
      setSaid({ text: 'Saved. The share is read again in the background.', ok: true });
      saved();
    } catch (err) {
      setSaid({ text: refused(err), ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Group label="The share">
        <Row name="Name" note="as the library shows it">
          <input className="cx-sx-input" data-prose aria-label="Name" value={name} disabled={busy} onChange={(event) => setName(event.target.value)} />
        </Row>
        <Row name="Where it is" note="the computer and the folder on it">
          <input
            className="cx-sx-input"
            aria-label="Where it is"
            placeholder="//nas/music"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={address}
            disabled={busy}
            onChange={(event) => setAddress(event.target.value)}
          />
        </Row>
        <Row name="As a guest" note="for a share that asks no name" act={<Toggle on={guest} onChange={setGuest} disabled={busy} />} />
        {!guest && (
          <>
            <Row name="Name to sign in with">
              <input
                className="cx-sx-input"
                aria-label="Name to sign in with"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                value={username}
                disabled={busy}
                onChange={(event) => setUsername(event.target.value)}
              />
            </Row>
            <Row name="Password" note="empty keeps the one it has">
              <input className="cx-sx-input" type="password" aria-label="Password" autoComplete="new-password" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} />
            </Row>
          </>
        )}
        <Row name="Mount options" note="for mount.cifs, comma-separated, like vers=2.0; empty for none">
          <input
            className="cx-sx-input"
            aria-label="Mount options"
            placeholder="vers=3.0"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={options}
            disabled={busy}
            onChange={(event) => setOptions(event.target.value)}
          />
        </Row>
      </Group>
      <div className="cx-sx-ask">
        <p className="cx-set-say">{busy ? 'Trying the new details; the old ones come back if they do not mount.' : changed ? 'Not saved yet.' : 'Nothing changed.'}</p>
        <Btn go onClick={() => void send()} busy={busy} disabled={!changed || busy}>
          Save
        </Btn>
      </div>
      {said && (
        <p className="cx-sx-note" role={said.ok ? 'status' : 'alert'}>
          {said.text}
        </p>
      )}
    </>
  );
}
