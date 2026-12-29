/**
 * BeoLink into a room: whether Bang & Olufsen products and their app can play to it, and as which product it stands
 * among them. That is one device either way; only the Beoconnect Core has the discs of a changer in the app.
 */
import { useEffect, useState } from 'react';
import type { RoomInputs } from '@/api/client';
import { useApi } from '@/state/ServerContext';
import { ChoiceRow, PageHead, Row, Said, Toggle, useChange } from '@/art/setup/parts';
import type { SetupProps } from '@/art/setup/RoomSetup';
import { useT } from '@/i18n';

/** The server first sees whether the ports for it are free, which takes a few seconds. */
const PORTS_MS = 6000;

export function BeolinkPage({ config, room, save, back }: SetupProps & { back: () => void }) {
  const api = useApi();
  const t = useT();
  const { busy, said, run } = useChange();
  const [refused, setRefused] = useState(false);
  const beolink = room.inputs?.beolink;
  const enabled = beolink?.enabled === true;
  const connect = enabled && beolink.sourceManager === true;
  const other = config.zones?.find((one) => one.id !== room.id && one.inputs?.beolink?.enabled && one.inputs.beolink.sourceManager);

  useEffect(() => {
    setRefused(false);
    if (!connect) return undefined;
    let live = true;
    const ask = (): void =>
      void api
        .beolinkSourceManager()
        .then((found) => live && setRefused(found?.zoneId === room.id && found.refused))
        .catch(() => undefined);
    ask();
    const later = window.setTimeout(ask, PORTS_MS);
    return () => {
      live = false;
      window.clearTimeout(later);
    };
  }, [api, connect, room.id]);

  const update = (change: Partial<NonNullable<RoomInputs['beolink']>>): Promise<boolean> =>
    run('config', () => save({ inputs: { ...(room.inputs ?? {}), beolink: { enabled, ...(beolink ?? {}), ...change } } }));

  return (
    <div className="cx-set">
      <PageHead title="BeoLink" back={back} lead={t('beolink.lead', { room: room.name })} />
      <Row name="BeoLink" note={t(enabled ? 'beolink.on' : 'beolink.off')} on={enabled} act={<Toggle on={enabled} busy={busy === 'config'} onChange={(next) => void update({ enabled: next })} />} />
      {enabled && (
        <ChoiceRow
          name={t('beolink.shownAs')}
          value={connect ? 'connect' : 'sound'}
          busy={busy === 'config'}
          lead={t('beolink.shownAsLead')}
          options={[
            { value: 'sound', label: 'BeoSound Core' },
            { value: 'connect', label: 'Beoconnect Core', disabled: other && !connect ? t('beolink.elsewhere', { room: other.name }) : undefined },
          ]}
          onPick={(model) => void update({ sourceManager: model === 'connect' })}
        />
      )}
      {refused && <p className="cx-set-say">{t('beolink.refused')}</p>}
      <Said text={said?.text} />
    </div>
  );
}
