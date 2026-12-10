import { Body, Button, Screen, Title } from '../ui';
import { t } from '../strings';
import { LanguagePicker } from './LanguagePicker';

export function Welcome({ onFamily, onParent }: { onFamily: () => void; onParent: () => void }) {
  return (
    <Screen scroll large>
      <Title>{t.welcomeTitle}</Title>
      <Body>{t.welcomeBody}</Body>
      <Button testID="iAmFamily" label={t.iAmFamily} onPress={onFamily} />
      <Button testID="iAmParent" label={t.iAmParent} onPress={onParent} kind="secondary" />
      <LanguagePicker />
    </Screen>
  );
}
