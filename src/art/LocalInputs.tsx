/**
 * The inputs of a room's own speaker, such as the Apple TV on a television: this room's alone, where those of Sonn
 * can be played in every room. The speaker goes there by itself. One can be kept, which is also how it gets into the
 * Loxone app, and an admin makes one an input of Sonn where its speaker shares it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { ApiFavorite, ApiInput, ApiSpeakerInput, ApiZoneState } from '@/api/types';
import { HeartGlyph, HomeGlyph } from '@/art/glyphs';
import { InputGlyph } from '@/art/Inputs';
import { askInputs } from '@/art/Unheard';
import { useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** What the room's own speaker has; nothing without a room. Asked when the room opens; what is wired to a television seldom changes. */
function useSpeakerInputs(zoneId: number | null): [ApiSpeakerInput[], () => void] {
  const api = useApi();
  const [found, setFound] = useState<{ zoneId: number; inputs: ApiSpeakerInput[] } | null>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (zoneId === null) {
      return undefined;
    }
    let live = true;
    api.getSpeakerInputs(zoneId).then((inputs) => live && setFound({ zoneId, inputs }), () => undefined);
    return () => {
      live = false;
    };
  }, [api, zoneId, asked]);
  return [found?.zoneId === zoneId ? found.inputs : [], () => setAsked((times) => times + 1)];
}

/** The local inputs of a room, and what makes one an input of Sonn, for an admin and where its speaker shares it. */
export interface LocalInputs {
  /** All the speaker has, but for those that are inputs of Sonn by now. */
  inputs: ApiSpeakerInput[];
  shareOf: (input: ApiSpeakerInput) => (() => void) | undefined;
}

export function useLocalInputs(zoneId: number | null, admin: boolean): LocalInputs {
  const api = useApi();
  const [onSpeaker, askLocal] = useSpeakerInputs(zoneId);
  const shareOf = ({ id, shareable }: ApiSpeakerInput): (() => void) | undefined =>
    admin && shareable && zoneId !== null
      ? () =>
          void api.shareLocalInput(zoneId, id).then(
            () => {
              askLocal();
              askInputs();
            },
            () => undefined,
          )
      : undefined;
  return { inputs: onSpeaker.filter(({ sharedAs }) => !sharedAs), shareOf };
}

/** They as a list, for the page of the inputs and the room's sheet on a phone: one that is kept stays and has its heart lit. */
export function LocalInputRows({ local, zone, favorites, onFavorites }: { local: LocalInputs; zone: ApiZoneState; favorites: ApiFavorite[]; onFavorites: () => void }) {
  return (
    <ol className="cx-ov-list" style={{ '--wide': 1 } as React.CSSProperties}>
      {local.inputs.map((input) => (
        <SpeakerInputRow key={input.id} input={input} zone={zone} kept={favorites.find(({ source }) => source === input.id)} onKept={onFavorites} onShare={local.shareOf(input)} />
      ))}
    </ol>
  );
}

function Row({
  art,
  title,
  hint,
  aside,
  onPress,
}: {
  art: ReactNode;
  title: ReactNode;
  hint: string;
  /** At the end of the row, a press of its own. */
  aside?: ReactNode;
  onPress: () => void;
}) {
  return (
    <li>
      <button type="button" className="cx-upnext-item" title={hint} onClick={onPress}>
        {art}
        <span className="cx-upnext-txt">
          <span className="cx-upnext-title">{title}</span>
        </span>
      </button>
      {aside}
    </li>
  );
}

/** Makes a local input one of Sonn. */
function ShareKey({ name, onPress }: { name: string; onPress: () => void }) {
  const t = useT();
  return (
    <button type="button" className="cx-ov-keep" title={t('overview.share', { name })} aria-label={t('overview.share', { name })} onClick={onPress}>
      <HomeGlyph size={17} />
    </button>
  );
}

function InputArt({ icon }: { icon: ApiInput['icon'] }) {
  return (
    <span className="cx-upnext-art cx-ov-input" aria-hidden="true">
      <InputGlyph icon={icon} size={30} strokeWidth={1.1} />
    </span>
  );
}

/** The speaker goes there by itself, and comes on for it. With the heart it goes to the favourites, with the house to the inputs of Sonn. */
function SpeakerInputRow({
  input,
  zone,
  kept,
  onKept,
  onShare,
}: {
  input: ApiSpeakerInput;
  zone: ApiZoneState;
  /** As what the room keeps it, when it does. */
  kept?: ApiFavorite | undefined;
  /** It was kept or let go. */
  onKept: () => void;
  /** None where that cannot be done. */
  onShare?: (() => void) | undefined;
}) {
  const api = useApi();
  const t = useT();
  return (
    <Row
      art={<InputArt icon={input.icon} />}
      title={input.name}
      hint={t('house.listenIn', { room: zone.name })}
      aside={
        <span className="cx-ov-does">
          {onShare && <ShareKey name={input.name} onPress={onShare} />}
          <button
            type="button"
            className="cx-ov-keep"
            data-on={kept !== undefined || undefined}
            title={kept ? t('stage.favourite.remove') : t('overview.keep', { name: input.name })}
            aria-label={kept ? t('stage.favourite.remove') : t('overview.keep', { name: input.name })}
            onClick={() => void (kept ? api.removeFavorite(zone.id, kept.id) : api.addFavorite(zone.id, input.id, input.name)).then(onKept, () => undefined)}
          >
            <HeartGlyph size={17} filled={kept !== undefined} />
          </button>
        </span>
      }
      onPress={() => void api.selectInput(zone.id, input.id).catch(() => undefined)}
    />
  );
}
