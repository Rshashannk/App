import { useCallback, useEffect, useState } from 'react';
import { REMINDER_TEMPLATES, type ReminderRow, type ReminderTemplate } from '@family-checkin/core';
import type { ReminderRule } from '@family-checkin/contracts';
import { reminderApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { Body, Button, Row, Screen, Title } from '../ui';
import { ReminderEditor } from './ReminderEditor';
import { t } from '../strings';

export function describeRule(rule: ReminderRule): string {
  const times = rule.times.join(', ');
  switch (rule.repeat.type) {
    case 'daily':
      return `${t.daily} · ${times}`;
    case 'once':
      return `${t.onceOn(rule.startDate)} · ${times}`;
    case 'interval':
      return `${t.everyNDays(rule.repeat.everyDays)} · ${times}`;
    case 'weekdays':
      return `${t.onDays(rule.repeat.days.map((d) => t.weekdayShort[d - 1] ?? '').join(', '))} · ${times}`;
  }
}

type Mode =
  | { kind: 'list' }
  | { kind: 'pick' }
  | { kind: 'new'; template: ReminderTemplate }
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
      <Screen scroll>
        <Title>{t.pickTemplate}</Title>
        {REMINDER_TEMPLATES.map((tpl) => (
          <Button
            key={tpl.kind}
            testID={`template-${tpl.kind}`}
            label={t.kinds[tpl.kind]}
            onPress={() => setMode({ kind: 'new', template: tpl })}
            kind="secondary"
          />
        ))}
        <Button testID="back" label={t.back} onPress={() => setMode({ kind: 'list' })} />
      </Screen>
    );

  return (
    <Screen scroll>
      <Title>{t.remindersTitle}</Title>
      {items.map((r) => (
        <Row key={r.id} testID={`reminder-${r.title}`}>
          <Body>{r.paused ? `${r.title} (${t.paused})` : r.title}</Body>
          <Body>{describeRule(r.rule)}</Body>
          <Button
            testID={`edit-${r.title}`}
            label={t.editReminder}
            onPress={() => setMode({ kind: 'edit', reminder: r })}
            kind="secondary"
          />
          <Button
            testID={`pause-${r.title}`}
            label={r.paused ? t.resume : t.pause}
            onPress={() => void act(() => reminderApi.setPaused(r.id, !r.paused))}
            kind="secondary"
          />
          <Button
            testID={`delete-${r.title}`}
            label={t.remove}
            onPress={() => void act(() => reminderApi.remove(r.id))}
            kind="secondary"
          />
        </Row>
      ))}
      <Button
        testID="addReminder"
        label={t.addReminder}
        onPress={() => setMode({ kind: 'pick' })}
      />
      {error && (
        <Body tone="error" testID="error">
          {error}
        </Body>
      )}
      <Button testID="back" label={t.back} onPress={props.onBack} kind="secondary" />
    </Screen>
  );
}
