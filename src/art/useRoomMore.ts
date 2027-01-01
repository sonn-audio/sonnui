/**
 * What the room's sheet has on a phone beside its lists, as the phone has no page of the room: what was
 * written about the record or the CD that plays, and the inputs of the room's own speaker.
 */
import type { ApiDisc, ApiZoneState } from '@/api/types';
import { discOn } from '@/art/Changer';
import { useLocalInputs } from '@/art/LocalInputs';
import { useLinerNotes } from '@/art/Platter';
import type { RoomMore } from '@/art/Rail';
import { useRecords } from '@/art/Records';
import { turntableOf, type Cur } from '@/art/useCur';
import { bareAlbum } from '@/lib/title';
import { useApi } from '@/state/ServerContext';

/** Nothing on a desk, and nothing is asked there. */
export function useRoomMore(zone: ApiZoneState | null, cur: Cur, discs: ApiDisc[], admin: boolean, phone: boolean): RoomMore | undefined {
  const api = useApi();
  const disc = phone ? discOn(cur, discs) : undefined;
  const turntable = phone ? turntableOf(cur) : undefined;
  /* A CD in the changer is known by its place there; what was written is kept with the CD itself. */
  const records = useRecords(api, disc ? cur.music : null);
  const held = turntable?.id ?? (disc && records.find(({ album }) => bareAlbum(album) === bareAlbum(disc.album))?.id);
  const story = useLinerNotes(cur.music?.source?.id, held || undefined);
  const local = useLocalInputs(phone && zone ? zone.id : null, admin);
  return phone ? { story, local } : undefined;
}
