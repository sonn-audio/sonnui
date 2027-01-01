/**
 * Where an album is played from, when more than one place has it: the house's own files, or a service.
 *
 * Words in the line of what can be done with it, the one in use lit, as the sources over the catalogue are.
 */
import type { ContentItem, ContentService } from '@/api/content';
import { ForwardGlyph } from '@/art/glyphs';
import { serviceAlone } from '@/art/useOrigin';
import { useT } from '@/i18n';

export function serviceName(services: ContentService[], service: string): string {
  return services.find(({ id }) => id === service || service.startsWith(`${id}@`))?.name ?? service;
}

export function Places({
  places,
  from,
  services,
  onChoose,
  onOpen,
}: {
  places: ContentItem[];
  /** The one in use. */
  from: ContentItem;
  services: ContentService[];
  onChoose: (album: ContentItem) => void;
  /** To the page of the one in use, where this is not that page. */
  onOpen?: ((album: ContentItem) => void) | undefined;
}) {
  const t = useT();
  return (
    <span className="cx-browse-room cx-places mono" role="group" aria-label={t('browse.playFrom')}>
      <span>{t('browse.from')}</span>
      {places.map((place) => {
        const name = serviceName(services, place.service);
        const on = serviceAlone(place.service) === serviceAlone(from.service);
        return on && onOpen ? (
          <button type="button" className="cx-wire mono" key={place.id} aria-current="true" title={t('browse.openAt', { service: name })} onClick={() => onOpen(place)}>
            {name}
            <ForwardGlyph size={11} />
          </button>
        ) : (
          <button type="button" className="cx-wire mono" key={place.id} aria-current={on || undefined} onClick={() => !on && onChoose(place)}>
            {name}
          </button>
        );
      })}
    </span>
  );
}
