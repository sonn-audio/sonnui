/**
 * Radio, in the settings panel: the stations that come with the server (Radio Paradise, SomaFM),
 * TuneIn's presets of one's own account, and stations of one's own, found in the station index by
 * name or added by their address.
 *
 * Opened from the Radio row of Music's sources (`SourcesSetup`). Every change is saved as it is
 * made; a station found can be heard through the server before it is added.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { OwnStation, RadioConfig, StationHit } from '@/api/client';
import { refused } from '@/art/FirstMusic';
import { RadioGlyph } from '@/art/glyphs';
import { Group, SettingsPanel } from '@/art/settings/Panel';
import { Act, Acts, Field, Row, Said, Toggle, useChange } from '@/art/setup/parts';
import { useApi } from '@/state/ServerContext';

export function RadioPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi();
  const [radio, setRadio] = useState<RadioConfig | null>(null);
  const [stations, setStations] = useState<OwnStation[] | null>(null);
  const { busy, said, run } = useChange();
  const [tuneIn, setTuneIn] = useState<string | null>(null);

  const read = useCallback(async (): Promise<void> => {
    const [config, own] = await Promise.all([api.roomsConfig().catch(() => null), api.ownStations().catch(() => null)]);
    if (config) setRadio(config.content?.radio ?? {});
    if (own) setStations(own);
  }, [api]);
  useEffect(() => {
    if (!open) return;
    setTuneIn(null);
    void read();
  }, [open, read]);

  const paradise = radio?.radioParadise?.enabled !== false;
  const soma = radio?.somaFm?.enabled === true;
  const user = radio?.tuneInUsername?.trim() ?? '';

  const toggle = (key: 'radioParadise' | 'somaFm', enabled: boolean): Promise<boolean> =>
    run(key, async () => {
      await api.saveRadio({ [key]: { enabled } });
      await read();
    });

  /* A TuneIn account is asked for its presets first: one without any offers nothing. */
  const saveTuneIn = (username: string): Promise<boolean> =>
    run('tunein', async () => {
      setTuneIn(null);
      if (!username) {
        await api.saveRadio({ tuneInUsername: null });
        await read();
        return;
      }
      const answer = await api.checkTuneIn(username);
      if (!answer.valid) {
        setTuneIn(answer.message || answer.error || `TuneIn knows no presets for ${username}.`);
        return;
      }
      await api.saveRadio({ tuneInUsername: username });
      setTuneIn(`${answer.presetCount ?? 0} preset${answer.presetCount === 1 ? '' : 's'} from TuneIn.`);
      await read();
    });

  const remove = (station: OwnStation): Promise<boolean> =>
    run(station.id, async () => {
      await api.removeStation(station.id);
      await read();
    });

  return (
    <SettingsPanel open={open} onClose={onClose} label="Radio" mark={<RadioGlyph size={22} />} title="Radio" sub="stations in every room, nothing to sign in to">
      <Group label="Comes with it">
        <Row name="Radio Paradise" note="listener-supported, no ads" on={paradise} act={<Toggle on={paradise} busy={busy === 'radioParadise'} onChange={(next) => void toggle('radioParadise', next)} title="Radio Paradise" />} />
        <Row name="SomaFM" note="some thirty channels from San Francisco" on={soma} act={<Toggle on={soma} busy={busy === 'somaFm'} onChange={(next) => void toggle('somaFm', next)} title="SomaFM" />} />
      </Group>
      <Group label="TuneIn">
        <Field name="Account" note="your presets in TuneIn, as stations here; empty for none" value={user} placeholder="your TuneIn username" onSave={(value) => void saveTuneIn(value)} />
        {tuneIn && <p className="cx-set-say">{tuneIn}</p>}
      </Group>
      <Group label="Your own stations">
        {stations?.length === 0 && <Row name="None yet" note="find one below, or add one by its address" />}
        {stations?.map((station) => (
          <Row
            key={station.id}
            name={station.name}
            note={station.stream}
            on
            act={
              <Act onClick={() => void remove(station)} busy={busy === station.id} disabled={busy !== null}>
                Remove
              </Act>
            }
          />
        ))}
        <Said text={said?.text} />
      </Group>
      <Find onAdded={read} known={stations ?? []} open={open} />
    </SettingsPanel>
  );
}

/** A station found by name in the index, or given by hand: heard first, then added. */
function Find({ onAdded, known, open }: { onAdded: () => Promise<void>; known: OwnStation[]; open: boolean }) {
  const api = useApi();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<StationHit[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [byHand, setByHand] = useState(false);
  const [name, setName] = useState('');
  const [stream, setStream] = useState('');
  const audio = useRef<HTMLAudioElement | null>(null);

  const stop = (): void => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  };
  useEffect(() => {
    if (!open) stop();
    return stop;
  }, [open]);

  const look = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!query.trim()) return;
    setLooking(true);
    setSaid(null);
    try {
      const found = await api.findStations(query.trim());
      setHits(found);
      if (found.length === 0) setSaid(`No station called “${query.trim()}” in the index.`);
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setLooking(false);
    }
  };

  const hear = (stream: string): void => {
    if (playing === stream) return stop();
    stop();
    const next = new Audio(api.stationPreview(stream));
    next.onerror = () => {
      setPlaying(null);
      setSaid('That station does not play right now.');
    };
    audio.current = next;
    setPlaying(stream);
    void next.play().catch(() => setPlaying(null));
  };

  const add = async (key: string, station: Parameters<typeof api.addStation>[0]): Promise<void> => {
    setAdding(key);
    setSaid(null);
    try {
      await api.addStation(station);
      stop();
      await onAdded();
      if (key === 'hand') {
        setName('');
        setStream('');
        setByHand(false);
      }
    } catch (err) {
      setSaid(refused(err));
    } finally {
      setAdding(null);
    }
  };

  const have = new Set(known.map((station) => station.source?.stationId ?? station.stream));
  return (
    <Group label="Add a station">
      <Row name="Find by name" note="in the station index, the most listened to first">
        <form className="cx-sx-inline" onSubmit={(event) => void look(event)}>
          <input className="cx-sx-input" data-short aria-label="Station name" placeholder="NPO Radio 2" value={query} onChange={(event) => setQuery(event.target.value)} spellCheck={false} />
          <button className="cx-sx-btn" type="submit" disabled={!query.trim() || looking}>
            {looking ? 'Looking' : 'Find'}
          </button>
        </form>
      </Row>
      {hits?.map((hit) => {
        const there = have.has(hit.id) || have.has(hit.stream);
        return (
          <Row
            key={hit.id}
            name={hit.name}
            note={[hit.country, hit.codec && hit.bitrate ? `${hit.codec} ${hit.bitrate} kbps` : hit.codec].filter(Boolean).join(' · ')}
            on={there}
            act={
              <Acts>
                <Act onClick={() => hear(hit.stream)}>{playing === hit.stream ? 'Stop' : 'Hear'}</Act>
                {there ? (
                  <Act onClick={() => undefined} disabled>Added</Act>
                ) : (
                  <Act
                    onClick={() => void add(hit.id, { name: hit.name, stream: hit.stream, ...(hit.coverurl ? { coverurl: hit.coverurl } : {}), source: { provider: 'radiobrowser', stationId: hit.id } })}
                    busy={adding === hit.id}
                    disabled={adding !== null}
                  >
                    Add
                  </Act>
                )}
              </Acts>
            }
          />
        );
      })}
      <Row name="By its address" note="a stream the index does not have" act={<Act onClick={() => setByHand((was) => !was)} expanded={byHand}>{byHand ? 'Close' : 'Add'}</Act>}>
        {byHand && (
          <form
            className="cx-sx-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim() && /^https?:\/\//i.test(stream.trim())) void add('hand', { name: name.trim(), stream: stream.trim() });
            }}
          >
            <input className="cx-sx-input" data-short aria-label="Name" placeholder="its name" value={name} onChange={(event) => setName(event.target.value)} />
            <input className="cx-sx-input" data-short aria-label="Stream address" placeholder="https://…" value={stream} onChange={(event) => setStream(event.target.value)} spellCheck={false} autoCapitalize="none" />
            <button className="cx-sx-btn" type="submit" disabled={!name.trim() || !/^https?:\/\//i.test(stream.trim()) || adding !== null}>
              {adding === 'hand' ? 'Adding' : 'Add station'}
            </button>
          </form>
        )}
      </Row>
      <Said text={said} />
    </Group>
  );
}
