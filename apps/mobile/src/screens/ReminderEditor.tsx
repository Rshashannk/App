import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { reminderRule, type ReminderKind, type ReminderRule } from '@family-checkin/contracts';
import { ruleFromTemplate, type ReminderRow, type ReminderTemplate } from '@family-checkin/core';
import { reminderApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { Banner, Body, Button, Card, Checkbox, Field, Screen, Small } from '../ui';
import { t } from '../strings';
import { describeRule } from './reminder-text';

/** A spoken reminder, already answered on the voice screen, waiting for the last check. */
export interface VoiceResult {
  heard: string;
  kind: ReminderKind;
  title: string | null;
  rule: ReminderRule;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Parses "8:00, 20:30" into ["08:00", "20:30"], or null when any part is not a time. */
export function parseTimes(text: string): string[] | null {
  const parts = text
    .split(/[,\s]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (/^\d:\d\d$/.test(p) ? `0${p}` : p));
  if (parts.length === 0 || !parts.every((p) => TIME.test(p))) return null;
  return [...new Set(parts)].sort();
}

/**
 * Create or change one reminder. A medicine reminder cannot be saved until the person ticks
 * "I checked the medicine name and times" (PRD story 7); the server enforces the same rule.
 */
export function ReminderEditor(props: {
  circleId: string;
  parentToday: string;
  template?: ReminderTemplate;
  existing?: ReminderRow;
  draft?: VoiceResult;
  onDone: () => void;
  onBack: () => void;
}) {
  const { existing, template, draft } = props;
  const kind: ReminderKind = existing?.kind ?? draft?.kind ?? template?.kind ?? 'custom';
  const base: ReminderRule | null =
    existing?.rule ??
    draft?.rule ??
    (template ? ruleFromTemplate(template, props.parentToday) : null);
  const isOnce = base?.repeat.type === 'once';
  const needsName = kind === 'medicine' || template?.needsName === true;

  const [title, setTitle] = useState(
    existing?.title ?? draft?.title ?? (needsName ? '' : t.kinds[kind]),
  );
  const [times, setTimes] = useState((base?.times ?? ['09:00']).join(', '));
  const [date, setDate] = useState(base?.startDate ?? props.parentToday);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const parsed = parseTimes(times);
    if (!parsed) return setError(t.badTimes);
    if (kind === 'medicine' && !confirmed) return setError(t.needsConfirm);
    const rule: ReminderRule = {
      version: 1,
      times: parsed,
      repeat: base?.repeat ?? { type: 'daily' },
      startDate: isOnce ? date : (base?.startDate ?? props.parentToday),
      endDate: isOnce ? date : (base?.endDate ?? null),
    };
    if (!reminderRule.safeParse(rule).success) return setError(isOnce ? t.badDate : t.badTimes);
    setBusy(true);
    try {
      await reminderApi.save({
        circleId: props.circleId,
        id: existing?.id ?? randomUUID(),
        kind,
        title: title.trim(),
        rule,
        confirmed: kind === 'medicine' ? confirmed : false,
      });
      props.onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t.kinds[kind]} onBack={props.onBack}>
      {draft && (
        <Card tone="info">
          <Small testID="youSaid">{t.youSaid(draft.heard)}</Small>
          <Body testID="understood" bold>{`${t.understood} ${describeRule(draft.rule)}`}</Body>
        </Card>
      )}
      <Card>
        <Field
          testID="reminderTitle"
          label={kind === 'medicine' ? t.medicineName : t.reminderName}
          value={title}
          onChangeText={(v) => {
            setTitle(v);
            setConfirmed(false);
          }}
          maxLength={120}
        />
        <Field
          testID="reminderTimes"
          label={t.times}
          value={times}
          onChangeText={(v) => {
            setTimes(v);
            setConfirmed(false);
          }}
          keyboardType="numbers-and-punctuation"
        />
        {isOnce && (
          <Field testID="reminderDate" label={t.date} value={date} onChangeText={setDate} />
        )}
      </Card>
      {kind === 'medicine' && (
        <Checkbox
          testID="confirmMedicine"
          label={confirmed ? t.confirmed : t.confirmMedicine}
          checked={confirmed}
          onToggle={() => setConfirmed((c) => !c)}
        />
      )}
      {error && (
        <Banner tone="error" testID="reminderError">
          {error}
        </Banner>
      )}
      <Button
        testID="saveReminder"
        icon="checkmark"
        label={t.save}
        onPress={() => void save()}
        busy={busy}
        disabled={title.trim().length === 0 || (kind === 'medicine' && !confirmed)}
      />
    </Screen>
  );
}
