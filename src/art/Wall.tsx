/**
 * The wall: the page of the room you are in.
 *
 * The rooms themselves are listed on Home and in the room sheet, so the wall carries nothing but the page.
 * At rest the house is a gallery — see `Gallery`.
 */
import { useApi } from '@/state/ServerContext';
import { useT } from '@/i18n';
import { zoneSleeveCss } from '@/art/cover';
import { PowerGlyph, SpeakerGlyph } from '@/art/glyphs';
import { mainTitle } from '@/lib/title';
import type { Channel } from '@/art/useCur';

export function Wall({ children }: { children: React.ReactNode }) {
  return (
    <div className="cx-wall">
      <div className="cx-wall-room">{children}</div>
    </div>
  );
}

/**
 * The house at rest: every room the same width, each showing what is on in it.
 *
 * This is the gallery — the picture a panel in a hallway shows when nobody is touching it, where the
 * useful question is not *what is this* but *what is the house doing*. A room with a record shows its
 * sleeve whole with the name and the record under it and a hairline of how far along it is; a quiet
 * room shows its name on the dark. Pressing a room stands you in it and wakes the screen.
 */
export function Gallery({
  channels,
  currentMusicId,
  onSelect,
  onLeave,
}: {
  channels: Channel[];
  currentMusicId: number | null;
  onSelect: (zoneId: number) => void;
  onLeave: () => void;
}) {
  const api = useApi();
  const t = useT();
  return (
    <div
      className="cx-gallery"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button') === null) {
          onLeave();
        }
      }}
    >
      {channels.map((channel) => {
        const music = channel.music;
        const cover = zoneSleeveCss(api, music, 640);
        const playing = channel.playing && channel.hasTrack;
        const off = music.powerState?.power === 'off';
        const pct = channel.hasTrack && music.duration > 0 ? Math.min(100, (music.position / music.duration) * 100) : null;
        return (
          <button
            type="button"
            className="cx-gal-room"
            key={music.id}
            data-current={music.id === currentMusicId || undefined}
            data-quiet={!channel.hasTrack || undefined}
            data-on={playing || undefined}
            onClick={() => {
              onSelect(music.id);
              onLeave();
            }}
          >
            <span className="cx-gal-cov" style={cover && channel.hasTrack ? { backgroundImage: cover } : undefined} aria-hidden="true">
              {!channel.hasTrack && (off ? <PowerGlyph size={22} /> : <SpeakerGlyph size={22} />)}
            </span>
            <span className="cx-gal-name mono">
              {playing && <i className="cx-house-lit" aria-hidden="true" />}
              {music.name}
              {channel.members.length > 1 && <i className="cx-house-plus"> +{channel.members.length - 1}</i>}
            </span>
            {channel.hasTrack ? (
              <>
                <span className="cx-gal-title">{music.track?.title ? mainTitle(music.track.title) : ''}</span>
                {music.track?.artist && <span className="cx-gal-artist">{music.track.artist}</span>}
              </>
            ) : (
              <span className="cx-gal-artist">{off ? t('wall.off') : t('wall.quiet')}</span>
            )}
            {pct !== null && (
              <span className="cx-gal-prog" aria-hidden="true">
                <i style={{ width: `${pct}%` }} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
