import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

export const colors = {
  bg: '#FFFFFF',
  text: '#1B1B1F',
  muted: '#4A4A55',
  primary: '#1F5FBF',
  ok: '#1E7D3C',
  error: '#B3261E',
};

export function Screen({ children, scroll }: { children: ReactNode; scroll?: boolean }) {
  if (scroll)
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.screen}>
        {children}
      </ScrollView>
    );
  return <View style={styles.screen}>{children}</View>;
}

/** A row in a list: text on the left, an optional action on the right. */
export function Row(props: { children: ReactNode; action?: ReactNode; testID?: string }) {
  return (
    <View testID={props.testID} style={styles.row}>
      <View style={styles.rowText}>{props.children}</View>
      {props.action}
    </View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  );
}

export function Body({
  children,
  testID,
  tone,
}: {
  children: ReactNode;
  testID?: string;
  tone?: 'error' | 'ok' | undefined;
}) {
  return (
    <Text
      testID={testID}
      style={[styles.body, tone === 'error' && styles.error, tone === 'ok' && styles.ok]}
    >
      {children}
    </Text>
  );
}

export function Button(props: {
  label: string;
  onPress: () => void;
  testID: string;
  busy?: boolean;
  disabled?: boolean;
  kind?: 'primary' | 'secondary' | 'huge';
}) {
  const kind = props.kind ?? 'primary';
  const disabled = props.disabled === true || props.busy === true;
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled, busy: props.busy === true }}
      disabled={disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'secondary' && styles.secondary,
        kind === 'huge' && styles.huge,
        (pressed || disabled) && styles.dim,
      ]}
    >
      {props.busy ? (
        <ActivityIndicator color={kind === 'secondary' ? colors.primary : '#fff'} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            kind === 'secondary' && styles.secondaryText,
            kind === 'huge' && styles.hugeText,
          ]}
        >
          {props.label}
        </Text>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string; testID: string }) {
  const { label, ...input } = props;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={styles.input}
        placeholderTextColor={colors.muted}
        {...input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 72, gap: 16 },
  scroll: { flex: 1, backgroundColor: colors.bg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EC',
  },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  body: { fontSize: 18, lineHeight: 26, color: colors.text },
  error: { color: colors.error },
  ok: { color: colors.ok },
  button: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  secondary: { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.primary },
  huge: { minHeight: 200, borderRadius: 100, backgroundColor: colors.ok, marginVertical: 24 },
  dim: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  secondaryText: { color: colors.primary },
  hugeText: { fontSize: 36, fontWeight: '800' },
  field: { gap: 6 },
  label: { fontSize: 16, color: colors.muted },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#8A8A96',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 20,
    color: colors.text,
  },
});
