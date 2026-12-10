import { createContext, useContext, type ReactNode } from 'react';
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
import { colors, sizes } from './theme';

export { colors };

/**
 * Parent screens render with large text and 64 dp touch targets (PRD: usable without help).
 * Text still follows the phone's own font-size setting on top of this (allowFontScaling).
 */
const LargeText = createContext(false);
const useSizes = () => (useContext(LargeText) ? sizes.large : sizes.normal);

export function Screen({
  children,
  scroll,
  large,
}: {
  children: ReactNode;
  scroll?: boolean;
  large?: boolean;
}) {
  const content = scroll ? (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.screen}>
      {children}
    </ScrollView>
  ) : (
    <View style={styles.screen}>{children}</View>
  );
  return <LargeText.Provider value={large === true}>{content}</LargeText.Provider>;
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
  const s = useSizes();
  return (
    <Text accessibilityRole="header" style={[styles.title, { fontSize: s.body + 10 }]}>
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
  const s = useSizes();
  return (
    <Text
      testID={testID}
      style={[
        styles.body,
        { fontSize: s.body, lineHeight: s.line },
        tone === 'error' && styles.error,
        tone === 'ok' && styles.ok,
      ]}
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
  const s = useSizes();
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
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        { minHeight: s.target },
        kind === 'secondary' && styles.secondary,
        kind === 'huge' && styles.huge,
        (pressed || disabled) && styles.dim,
      ]}
    >
      {props.busy ? (
        <ActivityIndicator color={kind === 'secondary' ? colors.primary : colors.onPrimary} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { fontSize: s.button },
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
  const s = useSizes();
  const { label, ...input } = props;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { fontSize: s.label }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, { minHeight: s.target, fontSize: s.input }]}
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
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EC',
  },
  rowText: { flex: 1, minWidth: 160, gap: 2 },
  title: { fontWeight: '700', color: colors.text },
  body: { color: colors.text },
  error: { color: colors.error },
  ok: { color: colors.ok },
  button: {
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  secondary: { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.primary },
  huge: { minHeight: 200, borderRadius: 100, backgroundColor: colors.ok, marginVertical: 24 },
  dim: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontWeight: '600', textAlign: 'center' },
  secondaryText: { color: colors.primary },
  hugeText: { fontSize: 36, fontWeight: '800' },
  field: { gap: 6 },
  label: { color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    color: colors.text,
  },
});
