import { createContext, useContext } from 'react';
import type { Locale } from '@family-checkin/contracts';
import { Body, Button, Row } from '../ui';
import { LOCALES, t } from '../strings';

export const LanguageContext = createContext<{ lang: Locale; pick: (l: Locale) => void }>({
  lang: 'en',
  pick: () => undefined,
});

/** Each member picks their own language; names are shown in their own script. */
export function LanguagePicker() {
  const { lang, pick } = useContext(LanguageContext);
  return (
    <>
      <Body>{t.language}</Body>
      <Row testID="languagePicker">
        {LOCALES.map((l) => (
          <Button
            key={l}
            testID={`language-${l}`}
            label={l === lang ? `✓ ${t.voiceLanguages[l]}` : t.voiceLanguages[l]}
            onPress={() => pick(l)}
            kind={l === lang ? 'primary' : 'secondary'}
          />
        ))}
      </Row>
    </>
  );
}
