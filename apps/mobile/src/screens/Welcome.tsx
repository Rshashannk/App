import { StyleSheet, View } from 'react-native';
import { Body, Icon, NavGroup, NavRow, Screen, Title, colors } from '../ui';
import { space } from '../theme';
import { t } from '../strings';
import { LanguagePicker } from './LanguagePicker';

/** First screen: who are you? Two big, plainly labelled choices, and the language right here. */
export function Welcome({ onFamily, onParent }: { onFamily: () => void; onParent: () => void }) {
  return (
    <Screen large>
      <View style={styles.hero}>
        <View style={styles.mark}>
          <Icon name="heart" size={44} color={colors.onPrimary} />
        </View>
        <Title>{t.welcomeTitle}</Title>
        <Body muted center>
          {t.welcomeBody}
        </Body>
      </View>
      <NavGroup>
        <NavRow
          testID="iAmFamily"
          icon="people"
          label={t.iAmFamily}
          detail={t.iAmFamilyHint}
          onPress={onFamily}
        />
      </NavGroup>
      <NavGroup>
        <NavRow
          testID="iAmParent"
          icon="keypad"
          label={t.iAmParent}
          detail={t.iAmParentHint}
          onPress={onParent}
        />
      </NavGroup>
      <LanguagePicker />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.md, paddingVertical: space.xl },
  mark: {
    width: 88,
    height: 88,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
