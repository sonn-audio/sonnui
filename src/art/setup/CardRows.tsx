/**
 * Which sound card, and how the sound gets to it: two rows, the second only where a card can be
 * reached in more than one way. For what a Sonn Client plays on and what it records from alike.
 */
import { ChoiceRow, type Option } from '@/art/setup/parts';
import { cardsOf, wayInto, type Listed } from '@/art/setup/cards';
import { useT } from '@/i18n';

export function CardRows({
  name,
  listed,
  inUse,
  byDefault,
  busy,
  lead,
  onPick,
}: {
  name: string;
  listed: Listed[];
  inUse: string | undefined;
  /** What choosing none is called; left out where one has to be chosen. */
  byDefault?: string | undefined;
  busy?: boolean | undefined;
  lead?: string | undefined;
  onPick: (id: string | undefined) => void;
}) {
  const t = useT();
  const cards = cardsOf(listed, inUse);
  const card = cards.find((one) => one.ways.some(({ id }) => id === inUse));
  const way = card?.ways.find(({ id }) => id === inUse)?.way;
  const options: Option<string>[] = [
    ...(byDefault ? [{ value: '', label: byDefault }] : []),
    ...cards.map(({ key, label }) => ({ value: key, label })),
    ...(inUse && !card ? [{ value: inUse, label: t('speaker.cardGone', { card: inUse.replace(/^alsa:/, '') }) }] : []),
  ];
  return (
    <>
      <ChoiceRow
        name={name}
        lead={lead}
        value={card?.key ?? inUse ?? ''}
        options={options}
        busy={busy}
        onPick={(key) => {
          const next = cards.find((one) => one.key === key);
          onPick(next ? wayInto(next, way) : undefined);
        }}
      />
      {card && card.ways.length > 1 && (
        <ChoiceRow
          name={t('speaker.cardWay')}
          lead={t('speaker.cardWayLead')}
          value={inUse}
          options={card.ways.map((one) => ({ value: one.id, label: one.way ? t(`speaker.cardWays.${one.way}`) : one.id.replace(/^alsa:/, '') }))}
          busy={busy}
          onPick={onPick}
        />
      )}
    </>
  );
}
