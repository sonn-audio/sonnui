/**
 * Rooms on one Sonn Client: each on a sound card of its own, or on channels of one they share.
 *
 * A card has one clock, so the rooms that share it play at one rate, and each has its own channels:
 * two for left and right, or one for a single speaker.
 */
import type { SonnCard, SonnDevice, SonnPlayer } from '@/api/client';
import { cardKey, channelsOf } from '@/art/setup/cards';

/** What a client has to say it can do before rooms can share its card. */
const FEATURE = 'output-channels';
/** The rate a shared card runs at when none was chosen, as the server has it. */
export const SHARED_RATE = 44_100;

const isDirect = (id: string): boolean => /^alsa:hw:/.test(id);
const plays = (player: SonnPlayer): boolean => player.enabled !== false;
const cards = (device: SonnDevice): SonnCard[] => device.registration?.outputs ?? [];

/** The card a speaker plays on; one that names none plays on the device's own choice. */
function cardOf(device: SonnDevice, player: SonnPlayer): string | undefined {
  const id = player.output ?? cards(device).find((card) => card.is_default)?.id;
  return id && cardKey(id);
}

/** The card itself behind a speaker, where its channels can be handed out. */
export function shareable(device: SonnDevice, player: SonnPlayer): SonnCard | null {
  if (!device.registration?.capabilities?.features?.includes(FEATURE)) return null;
  const key = cardOf(device, player);
  const card = cards(device).find((entry) => isDirect(entry.id) && cardKey(entry.id) === key);
  return card && channelsOf(card) > 2 ? card : null;
}

/** The other speakers on the same card. */
export function besides(device: SonnDevice, player: SonnPlayer): SonnPlayer[] {
  const key = cardOf(device, player);
  return (device.config?.players ?? []).filter((other) => other.clientId !== player.clientId && plays(other) && cardOf(device, other) === key);
}

/** Left and right next to each other, as amplifiers have them: 1 and 2, 3 and 4. */
export function pairsOf(card: SonnCard): number[][] {
  return Array.from({ length: Math.floor(channelsOf(card) / 2) }, (_, index) => [index * 2 + 1, index * 2 + 2]);
}

/** The device's speakers with one room more, and that room's speaker. Null when there is no place. */
export function withRoom(device: SonnDevice, inUse: Set<string>, clientId: string): { players: SonnPlayer[]; player: SonnPlayer } | null {
  const players = device.config?.players ?? [];
  // One a room has left is taken up again, with the channels it had.
  const left = players.find((player) => plays(player) && !inUse.has(player.clientId));
  if (left) return { players, player: left };

  const taken = new Set(players.filter(plays).map((player) => cardOf(device, player)));
  const free = cards(device).find((card) => isDirect(card.id) && !taken.has(cardKey(card.id)));
  if (free) {
    const player: SonnPlayer = { clientId, output: free.id, enabled: true };
    return { players: [...players, player], player };
  }

  for (const neighbour of players.filter(plays)) {
    const card = shareable(device, neighbour);
    if (!card) continue;
    // The room that had the card to itself goes on where it was heard: on the first two.
    const there = [neighbour, ...besides(device, neighbour)].map((player) => ({ ...player, output: card.id, outputChannels: player.outputChannels ?? [1, 2] }));
    const used = new Set(there.flatMap((player) => player.outputChannels));
    const pair = pairsOf(card).find((channels) => channels.every((channel) => !used.has(channel)));
    if (!pair) continue;
    const sampleRate = rateFor(card, neighbour);
    const player: SonnPlayer = { clientId, output: card.id, outputChannels: pair, sampleRate, enabled: true };
    const changed = new Map(there.map((entry) => [entry.clientId, { ...entry, sampleRate }]));
    return { players: [...players.map((entry) => changed.get(entry.clientId) ?? entry), player], player };
  }
  return null;
}

/** The rate a card runs at for the rooms on it. */
export function rateFor(card: SonnCard, player: SonnPlayer): number {
  const rates = card.sample_rates ?? [];
  if (player.outputChannels && player.sampleRate) return player.sampleRate;
  return rates.length === 0 || rates.includes(SHARED_RATE) ? SHARED_RATE : rates.includes(48_000) ? 48_000 : rates[0]!;
}
