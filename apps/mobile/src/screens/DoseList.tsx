import { StyleSheet, Text, View } from 'react-native';
import { Body, Button, Pill, colors, type IconName } from '../ui';
import { space, type Tone } from '../theme';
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
  if (props.doses.length === 0)
    return (
      <Body testID="noDoses" muted>
        {t.noDoses}
      </Body>
    );
  return (
    <View>
      {props.doses.map((d, index) => {
        // The server accepts a tick up to 1 hour early (record_dose).
        const canTick =
          props.onTick !== undefined &&
          d.state !== 'taken' &&
          d.at.getTime() <= now.getTime() + 3_600_000;
        const pill = PILLS[d.state];
        return (
          <View
            key={`${d.reminderId}-${d.at.getTime()}`}
            testID={`dose-${d.title}-${d.at.getTime()}`}
            style={[styles.item, index > 0 && styles.divider]}
          >
            <View style={styles.line}>
              <Text style={styles.time}>{formatTime(d.at.toISOString())}</Text>
              <View style={styles.flex}>
                <Body bold>{d.title}</Body>
                <Pill
                  tone={pill.tone}
                  icon={pill.icon}
                  label={capitalise(d.state === 'taken' ? t.taken : t.doseState[d.state])}
                />
              </View>
            </View>
            {canTick && (
              <Button
                testID={`tick-${d.title}`}
                icon="checkmark"
                label={t.markTaken}
                onPress={() => props.onTick?.(d)}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

const PILLS: Record<DayDose['state'], { tone: Tone; icon: IconName }> = {
  taken: { tone: 'ok', icon: 'checkmark-circle' },
  missed: { tone: 'error', icon: 'close-circle' },
  pending: { tone: 'warn', icon: 'alarm' },
  upcoming: { tone: 'info', icon: 'time-outline' },
};

const styles = StyleSheet.create({
  item: { gap: space.md, paddingVertical: space.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.hairline },
  line: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  time: {
    minWidth: 96,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    paddingTop: 2,
  },
  flex: { flex: 1, gap: space.sm },
});

/** "later" → "Later" (a no-op for scripts without case). */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
