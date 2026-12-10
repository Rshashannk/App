import { createContext, useContext } from 'react';
import type { Locale } from '@family-checkin/contracts';
import { Choice, Heading } from '../ui';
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
      <Heading>{t.language}</Heading>
      <Choice
        testID="language"
        label={t.language}
        value={lang}
        onChange={pick}
        options={LOCALES.map((l) => ({ value: l, label: t.voiceLanguages[l] }))}
      />
    </>
  );
}
