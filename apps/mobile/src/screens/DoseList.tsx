import { Body, Button, Row } from '../ui';
import type { DayDose } from '@family-checkin/core';
import { t } from '../strings';
import { formatTime } from '../lib/device';

/** Today's medicines. With onTick (parent phone) each due dose gets a "Mark taken" button. */
export function DoseList(props: {
  doses: DayDose[];
  onTick?: (dose: DayDose) => void;
  now?: Date;
}) {
  const now = props.now ?? new Date();
  if (props.doses.length === 0) return <Body testID="noDoses">{t.noDoses}</Body>;
  return (
    <>
      {props.doses.map((d) => {
        // The server accepts a tick up to 1 hour early (record_dose).
        const canTick =
          props.onTick !== undefined &&
          d.state !== 'taken' &&
          d.at.getTime() <= now.getTime() + 3_600_000;
        return (
          <Row
            key={`${d.reminderId}-${d.at.getTime()}`}
            testID={`dose-${d.title}-${d.at.getTime()}`}
            action={
              canTick ? (
                <Button
                  testID={`tick-${d.title}`}
                  label={t.markTaken}
                  onPress={() => props.onTick?.(d)}
                />
              ) : undefined
            }
          >
            <Body>{`${formatTime(d.at.toISOString())} · ${d.title}`}</Body>
            <Body tone={d.state === 'taken' ? 'ok' : d.state === 'missed' ? 'error' : undefined}>
              {d.state === 'taken' ? `✓ ${t.taken}` : t.doseState[d.state]}
            </Body>
          </Row>
        );
      })}
    </>
  );
}
