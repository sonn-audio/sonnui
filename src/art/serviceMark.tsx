/**
 * The services a thing is held in, as their marks, for a page that mixes services and has to say where
 * each came from. In one grey and as small as the words beside them: the sleeve is the only colour here.
 */
import { OWN, SERVICES } from '@/art/FirstMusic';
import { sourceMark } from '@/art/setup/SourcesSetup';
import { useT } from '@/i18n';

const NAMED = [...SERVICES, ...OWN];

/** `silent` inside a button that reads out its own name. */
export function ServiceMarks({ services, className = '', silent }: { services: string | string[]; className?: string; silent?: boolean }) {
  const t = useT();
  /* `applemusic@bridge-…` is an account of `applemusic`: two accounts are one mark. */
  const ids = [...new Set([services].flat().map((service) => service.split(/[@:]/)[0] ?? service))];
  const names = ids.map((id) => (id === 'library' ? t('sourcesSetup.library') : id === 'radio' ? t('catalogue.radio') : (NAMED.find((known) => known.id === id)?.name ?? id)));
  const label = t('browse.heldIn', { services: names.join(', ') });
  return (
    <span className={`cx-svc ${className}`} title={names.join(', ')} {...(silent ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}>
      {ids.map((id, at) => (
        <i key={id}>{sourceMark(id) ?? names[at]}</i>
      ))}
    </span>
  );
}
