/**
 * The sound cards of a Sonn Client, as someone chooses them.
 *
 * On Linux the client lists a card once for every name ALSA has for it, six or more, all with the same
 * description. What there is to choose is the card, and then how the sound gets to it: straight, with a
 * conversion where the card lacks the format, or shared with what else plays on the device. ALSA's other
 * names for the same card (`sysdefault`, `dmix`, `front`, `surround40`) are left out, unless one is in use.
 */
export type Listed = { id: string; name?: string };
export type WayToCard = 'direct' | 'converted' | 'shared';
export type Card = { key: string; label: string; ways: { way: WayToCard | null; id: string }[] };

const WAYS: Record<string, WayToCard> = { hw: 'direct', plughw: 'converted', default: 'shared' };
const ORDER: (WayToCard | null)[] = ['direct', 'converted', 'shared', null];

/** `alsa:plughw:CARD=DAC,DEV=0` in its parts; null for a name that is no way to a card. */
function parse(id: string): { kind: string; key: string } | null {
  const found = /^alsa:([^:]+):CARD=([^,]+)(?:,DEV=(\d+))?/.exec(id);
  return found ? { kind: found[1]!, key: `${found[2]}/${found[3] ?? '0'}` } : null;
}

/** What the names of one card have in common. */
export function cardKey(id: string): string {
  return parse(id)?.key ?? id;
}

/** The half of `card, device` that says most: a driver's name and a bare "USB Audio" say little. */
function shortName(name: string | undefined, id: string): string {
  const parts = (name ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  const [card, device] = [parts[0], parts[parts.length - 1]];
  const said = card && !/^snd[_-]/i.test(card) ? card : device;
  return said?.replace(CODEC, '') || id.replace(/^alsa:/, '');
}

/** What the driver of a card on a Raspberry Pi's header puts behind its name: ` HiFi multicodec-0`. */
const CODEC = /(?: HiFi)? \S+-\d+$/;

/**
 * How many channels a card really has. The driver of a card on the header says eight, whatever is on
 * it: that is what the header can carry. Such a card has two, but for the few whose name says more.
 */
export function channelsOf(card: Listed & { channels?: number }): number {
  const name = card.name ?? '';
  return CODEC.test(name) && !/\d+x\b|octo/i.test(name) ? Math.min(card.channels ?? 0, 2) : (card.channels ?? 0);
}

export function cardsOf(listed: Listed[], inUse: string | undefined): Card[] {
  const straight = new Set(listed.map((entry) => parse(entry.id)).filter((one) => one && (one.kind === 'hw' || one.kind === 'plughw')).map((one) => one!.key));
  const cards = new Map<string, Card & { full: string }>();
  for (const entry of listed) {
    const alsa = parse(entry.id);
    const known = alsa && straight.has(alsa.key) ? alsa : null;
    const way = known ? (WAYS[known.kind] ?? null) : null;
    if (known && !way && entry.id !== inUse) continue;
    const key = known?.key ?? entry.id;
    const card = cards.get(key) ?? { key, label: shortName(entry.name, entry.id), full: entry.name || entry.id, ways: [] };
    card.ways.push({ way, id: entry.id });
    cards.set(key, card);
  }
  const all = [...cards.values()];
  const twice = (of: (card: Card & { full: string }) => string, value: string): boolean => all.filter((card) => of(card) === value).length > 1;
  return all.map(({ key, label, full, ways }) => ({
    key,
    label: !twice((card) => card.label, label) ? label : !twice((card) => card.full, full) ? full : `${full} (${key.replace(/^alsa:/, '')})`,
    ways: ways.sort((a, b) => ORDER.indexOf(a.way) - ORDER.indexOf(b.way)),
  }));
}

/** Another card, reached the way the one before was where it can be, and straight otherwise. */
export function wayInto(card: Card, before: WayToCard | null | undefined): string {
  return (card.ways.find((one) => one.way !== null && one.way === before) ?? card.ways[0]!).id;
}

/** What the card behind an id is called. */
export function cardLabel(listed: Listed[], id: string): string {
  return cardsOf(listed, id).find((card) => card.ways.some((one) => one.id === id))?.label ?? id.replace(/^alsa:/, '');
}
