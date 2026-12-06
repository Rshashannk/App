import { Body, Button, Screen, Title } from '../ui';
import { t } from '../strings';

export function Welcome({ onFamily, onParent }: { onFamily: () => void; onParent: () => void }) {
  return (
    <Screen>
      <Title>{t.welcomeTitle}</Title>
      <Body>{t.welcomeBody}</Body>
      <Button testID="iAmFamily" label={t.iAmFamily} onPress={onFamily} />
      <Button testID="iAmParent" label={t.iAmParent} onPress={onParent} kind="secondary" />
    </Screen>
  );
}
