import { useCallback, useEffect, useState } from 'react';
import { REMINDER_TEMPLATES, type ReminderRow, type ReminderTemplate } from '@family-checkin/core';
import { reminderApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { StyleSheet, View } from 'react-native';
import type { ReminderKind } from '@family-checkin/contracts';
import {
  Banner,
  Body,
  Button,
  Card,
  Icon,
  NavGroup,
  NavRow,
  Pill,
  Screen,
  Small,
  colors,
  type IconName,
} from '../ui';
import { space } from '../theme';
import { ReminderEditor, type VoiceResult } from './ReminderEditor';
import { VoiceReminder } from './VoiceReminder';
import { describeRule } from './reminder-text';
import { t } from '../strings';

type Mode =
  | { kind: 'list' }
  | { kind: 'pick' }
  | { kind: 'new'; template: ReminderTemplate }
  | { kind: 'voice' }
  | { kind: 'fromVoice'; draft: VoiceResult }
  | { kind: 'edit'; reminder: ReminderRow };

/** The family manages the parent's reminders from their own phone (PRD story 7). */
export function RemindersScreen(props: {
  circleId: string;
  parentToday: string;
  onBack: () => void;
}) {
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [items, setItems] = useState<ReminderRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await reminderApi.list(props.circleId));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [props.circleId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const done = () => {
    setMode({ kind: 'list' });
    void load();
  };

  if (mode.kind === 'voice')
    return (
      <VoiceReminder
        parentToday={props.parentToday}
        onUnderstood={(draft) => setMode({ kind: 'fromVoice', draft })}
        onBack={() => setMode({ kind: 'pick' })}
      />
    );

  if (mode.kind === 'fromVoice')
    return (
      <ReminderEditor
        circleId={props.circleId}
        parentToday={props.parentToday}
        draft={mode.draft}
        onDone={done}
        onBack={() => setMode({ kind: 'voice' })}
      />
    );

  if (mode.kind === 'new' || mode.kind === 'edit')
    return (
      <ReminderEditor
        circleId={props.circleId}
        parentToday={props.parentToday}
        {...(mode.kind === 'new' ? { template: mode.template } : { existing: mode.reminder })}
        onDone={done}
        onBack={() => setMode({ kind: 'list' })}
      />
    );

  if (mode.kind === 'pick')
    return (
      <Screen title={t.pickTemplate} onBack={() => setMode({ kind: 'list' })}>
        <Button
          testID="sayIt"
          icon="mic"
          label={t.sayIt}
          onPress={() => setMode({ kind: 'voice' })}
        />
        <NavGroup>
          {REMINDER_TEMPLATES.map((tpl) => (
            <NavRow
              key={tpl.kind}
              testID={`template-${tpl.kind}`}
              icon={KIND_ICONS[tpl.kind]}
              label={t.kinds[tpl.kind]}
              onPress={() => setMode({ kind: 'new', template: tpl })}
            />
          ))}
        </NavGroup>
      </Screen>
    );

  return (
    <Screen title={t.remindersTitle} onBack={props.onBack}>
      <Button
        testID="addReminder"
        icon="add"
        label={t.addReminder}
        onPress={() => setMode({ kind: 'pick' })}
      />
      {error && (
        <Banner tone="error" testID="error">
          {error}
        </Banner>
      )}
      {items.length === 0 && <Body muted>{t.noRemindersYet}</Body>}
      {items.map((r) => (
        <Card key={r.id} testID={`reminder-${r.title}`}>
          <View style={styles.head}>
            <View style={[styles.disc, r.paused && styles.discPaused]}>
              <Icon name={KIND_ICONS[r.kind]} color={colors.onPrimary} />
            </View>
            <View style={styles.flex}>
              <Body bold>{r.title}</Body>
              <Small>{describeRule(r.rule)}</Small>
              {r.paused && <Pill tone="warn" icon="pause" label={t.paused} />}
            </View>
          </View>
          <View style={styles.actions}>
            <Button
              testID={`edit-${r.title}`}
              icon="create-outline"
              label={t.editReminder}
              onPress={() => setMode({ kind: 'edit', reminder: r })}
              kind="secondary"
              stacked
            />
            <Button
              testID={`pause-${r.title}`}
              icon={r.paused ? 'play' : 'pause'}
              label={r.paused ? t.resume : t.pause}
              onPress={() => void act(() => reminderApi.setPaused(r.id, !r.paused))}
              kind="secondary"
              stacked
            />
            <Button
              testID={`delete-${r.title}`}
              icon="trash-outline"
              label={t.remove}
              onPress={() => void act(() => reminderApi.remove(r.id))}
              kind="danger"
              stacked
            />
          </View>
        </Card>
      ))}
    </Screen>
  );
}

/** One icon per kind, used in the template list and on each reminder card. */
export const KIND_ICONS: Record<ReminderKind, IconName> = {
  medicine: 'medkit',
  water: 'water',
  walk: 'walk',
  blood_pressure: 'pulse',
  sugar: 'water-outline',
  eye_drops: 'eye',
  appointment: 'calendar',
  bill: 'receipt',
  call_family: 'call',
  custom: 'notifications',
};

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discPaused: { backgroundColor: colors.muted },
  flex: { flex: 1, gap: space.xs },
  actions: { flexDirection: 'row', gap: space.sm },
});
