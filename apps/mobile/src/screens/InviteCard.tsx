import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { api } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { Banner, Body, Button, Card, Heading } from '../ui';
import { colors, radius, space } from '../theme';
import { t } from '../strings';

/** Get a one-time code for the parent's phone, show it big, and share it in one tap. */
export function InviteCard({ circleId, parentName }: { circleId: string; parentName: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function getCode() {
    setBusy(true);
    setError(null);
    try {
      setCode(await api.createInvite(circleId, 'parent'));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Heading>{t.setupPhone(parentName)}</Heading>
      {code ? (
        <>
          <View style={styles.codeBox}>
            <Text
              testID="inviteCode"
              selectable
              style={styles.code}
              accessibilityLabel={code.split('').join(' ')}
            >
              {code}
            </Text>
          </View>
          <Body muted>{t.codeHelp}</Body>
          <Button
            testID="shareCode"
            icon="share-social"
            label={t.shareCode}
            onPress={() => void Share.share({ message: t.shareCodeMessage(code) })}
          />
        </>
      ) : (
        <Body muted>{t.codeHelp}</Body>
      )}
      <Button
        testID="getCode"
        icon="key"
        label={t.getCode}
        onPress={() => void getCode()}
        busy={busy}
        kind={code ? 'secondary' : 'primary'}
      />
      {error && (
        <Banner tone="error" testID="error">
          {error}
        </Banner>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  codeBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    paddingVertical: space.lg,
    alignItems: 'center',
  },
  code: {
    fontSize: 44,
    letterSpacing: 10,
    color: colors.text,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
});
