import { useState } from 'react';
import {
  nameVoiceDraft,
  parseVoiceReminder,
  resolveVoiceTime,
  ruleFromVoiceDraft,
  type VoiceDraft,
  type VoiceLanguage,
} from '@family-checkin/core';
import { StyleSheet, View } from 'react-native';
import { Banner, Body, Button, Card, Choice, Field, Heading, Pill, Screen, Small } from '../ui';
import { space } from '../theme';
import { currentLanguage, t } from '../strings';
import type { VoiceResult } from './ReminderEditor';

const LANGUAGES: VoiceLanguage[] = ['en', 'hi', 'es', 'te'];

/** 09:00 → "9:00 AM", 21:30 → "9:30 PM" (shown only to pick between morning and evening). */
function ampm(time: string): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Create a reminder by speaking (PRD story 7). The phone's own keyboard dictation turns speech
 * into text, so no speech service, cost or recording leaves the phone through us. The parser in
 * core reads the text; anything it is unsure of is asked here, and the result then goes to the
 * normal editor for the final check (medicine still needs the confirmation tick).
 */
export function VoiceReminder(props: {
  parentToday: string;
  initialLanguage?: VoiceLanguage;
  onUnderstood: (result: VoiceResult) => void;
  onBack: () => void;
}) {
  const [lang, setLang] = useState<VoiceLanguage>(props.initialLanguage ?? currentLanguage());
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [name, setName] = useState('');

  function understand() {
    setName('');
    setDraft(parseVoiceReminder(text, lang));
  }

  function accept(d: VoiceDraft) {
    const rule = ruleFromVoiceDraft(d, props.parentToday);
    if (rule) props.onUnderstood({ heard: d.heard, kind: d.kind, title: d.title, rule });
  }

  if (draft) {
    const ambiguous = draft.issues.filter((i) => i.type === 'ambiguous_time');
    const firstAmbiguous = ambiguous[0];
    const noName = draft.issues.some((i) => i.type === 'no_name');
    const noTime = draft.issues.some((i) => i.type === 'no_time');
    const ready = draft.issues.length === 0;
    return (
      <Screen title={t.voiceTitle} onBack={() => setDraft(null)}>
        <Card>
          <Small testID="youSaid">{t.youSaid(draft.heard)}</Small>
          <Body
            bold
          >{`${t.understood} ${t.kinds[draft.kind]}${draft.title ? ` · ${draft.title}` : ''}`}</Body>
          {draft.times.length > 0 && (
            <View style={styles.times}>
              {draft.times.map((time) => (
                <Pill key={time} tone="info" icon="time-outline" label={ampm(time)} />
              ))}
            </View>
          )}
          {draft.times.length > 0 && <Small testID="heardTimes">{draft.times.join(', ')}</Small>}
        </Card>
        {noTime && (
          <Banner tone="error" testID="noTime">
            {t.noTimeHeard}
          </Banner>
        )}
        {firstAmbiguous?.type === 'ambiguous_time' && (
          <Card testID="whichTime">
            <Heading>{t.whichTime}</Heading>
            {firstAmbiguous.options.map((option) => (
              <Button
                key={option}
                testID={`time-${option}`}
                icon={Number(option.slice(0, 2)) < 12 ? 'sunny-outline' : 'moon-outline'}
                label={ampm(option)}
                onPress={() => setDraft(resolveVoiceTime(draft, 0, option))}
                kind="secondary"
              />
            ))}
          </Card>
        )}
        {noName && (
          <Card>
            <Field
              testID="voiceMedicineName"
              label={t.noNameHeard}
              value={name}
              onChangeText={setName}
              maxLength={120}
            />
            <Button
              testID="setName"
              label={t.understand}
              onPress={() => setDraft(nameVoiceDraft(draft, name))}
              disabled={name.trim().length === 0}
            />
          </Card>
        )}
        {ready && (
          <Button
            testID="useThis"
            icon="checkmark"
            label={t.useThis}
            onPress={() => accept(draft)}
          />
        )}
        <Button
          testID="tryAgain"
          icon="mic-outline"
          label={t.tryAgain}
          onPress={() => setDraft(null)}
          kind="secondary"
        />
      </Screen>
    );
  }

  return (
    <Screen title={t.voiceTitle} onBack={props.onBack}>
      <Heading>{t.voiceLanguage}</Heading>
      <Choice
        testID="voiceLang"
        label={t.voiceLanguage}
        value={lang}
        onChange={setLang}
        options={LANGUAGES.map((l) => ({ value: l, label: t.voiceLanguages[l] }))}
      />
      <Banner tone="info">{t.voiceHelp}</Banner>
      <Field
        testID="voiceText"
        label={t.voiceInput}
        value={text}
        onChangeText={setText}
        multiline
        autoFocus
        maxLength={300}
        style={styles.multiline}
      />
      <Button
        testID="understand"
        icon="arrow-forward"
        label={t.understand}
        onPress={understand}
        disabled={text.trim().length === 0}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  multiline: { minHeight: 120, paddingTop: space.md, textAlignVertical: 'top' },
});
