import { StyleSheet, View } from 'react-native';
import { Body, Card, Checkbox, Heading, Icon, colors } from '../ui';
import { space } from '../theme';
import { t } from '../strings';

/**
 * The plain-language privacy notice, shown before anyone creates or joins a family. Each person
 * agrees on their own phone (a parent on theirs); the server refuses to proceed without it.
 */
export function ConsentNotice({ agreed, onToggle }: { agreed: boolean; onToggle: () => void }) {
  return (
    <Card>
      <Heading>{t.consentTitle}</Heading>
      {t.consentPoints.map((point) => (
        <View key={point} style={styles.point}>
          <Icon name="shield-checkmark" color={colors.primary} />
          <View style={styles.flex}>
            <Body>{point}</Body>
          </View>
        </View>
      ))}
      <Checkbox
        testID="consentAgree"
        label={agreed ? t.consentAgreed : t.consentAgree}
        checked={agreed}
        onToggle={onToggle}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
