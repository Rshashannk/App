import { useState } from 'react';
import {
  nameVoiceDraft,
  parseVoiceReminder,
  resolveVoiceTime,
  ruleFromVoiceDraft,
  type VoiceDraft,
  type VoiceLanguage,
} from '@family-checkin/core';
import { Body, Button, Field, Row, Screen, Title } from '../ui';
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
      <Screen scroll>
        <Title>{t.voiceTitle}</Title>
        <Body testID="youSaid">{t.youSaid(draft.heard)}</Body>
        <Body>{`${t.understood} ${t.kinds[draft.kind]}${draft.title ? ` · ${draft.title}` : ''}`}</Body>
        {draft.times.length > 0 && <Body testID="heardTimes">{draft.times.join(', ')}</Body>}
        {noTime && (
          <Body tone="error" testID="noTime">
            {t.noTimeHeard}
          </Body>
        )}
        {firstAmbiguous?.type === 'ambiguous_time' && (
          <Row testID="whichTime">
            <Body>{t.whichTime}</Body>
            {firstAmbiguous.options.map((option) => (
              <Button
                key={option}
                testID={`time-${option}`}
                label={ampm(option)}
                onPress={() => setDraft(resolveVoiceTime(draft, 0, option))}
                kind="secondary"
              />
            ))}
          </Row>
        )}
        {noName && (
          <>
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
          </>
        )}
        {ready && <Button testID="useThis" label={t.useThis} onPress={() => accept(draft)} />}
        <Button
          testID="tryAgain"
          label={t.tryAgain}
          onPress={() => setDraft(null)}
          kind="secondary"
        />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Title>{t.voiceTitle}</Title>
      <Body>{t.voiceLanguage}</Body>
      <Row>
        {LANGUAGES.map((l) => (
          <Button
            key={l}
            testID={`voiceLang-${l}`}
            label={l === lang ? `✓ ${t.voiceLanguages[l]}` : t.voiceLanguages[l]}
            onPress={() => setLang(l)}
            kind={l === lang ? 'primary' : 'secondary'}
          />
        ))}
      </Row>
      <Body>{t.voiceHelp}</Body>
      <Field
        testID="voiceText"
        label={t.voiceInput}
        value={text}
        onChangeText={setText}
        multiline
        autoFocus
        maxLength={300}
      />
      <Button
        testID="understand"
        label={t.understand}
        onPress={understand}
        disabled={text.trim().length === 0}
      />
      <Button testID="back" label={t.back} onPress={props.onBack} kind="secondary" />
    </Screen>
  );
}
