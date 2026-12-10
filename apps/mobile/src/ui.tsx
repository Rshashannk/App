import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, fonts, iconSize, radius, sizes, space, tones, type Tone } from './theme';
import { currentLanguage, t } from './strings';

export { colors };
export type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Parent screens render with large text and 64 dp touch targets (PRD: usable without help).
 * Text still follows the phone's own font-size setting on top of this (allowFontScaling).
 */
const LargeText = createContext(false);
const useSizes = () => (useContext(LargeText) ? sizes.large : sizes.normal);

let fontsLoaded = false;
/** Called once the Atkinson Hyperlegible files are loaded; until then the system font is used. */
export function setFontsLoaded(loaded: boolean) {
  fontsLoaded = loaded;
}

/** Atkinson for Latin-script languages; Hindi and Telugu use the phone's own script fonts. */
function font(bold: boolean): TextStyle {
  const latin = currentLanguage() === 'en' || currentLanguage() === 'es';
  if (fontsLoaded && latin) return { fontFamily: bold ? fonts.bold : fonts.regular };
  return { fontWeight: bold ? '700' : '400' };
}

/** An icon beside text is decoration: hidden from screen readers, which read the text. */
export function Icon({ name, size, color }: { name: IconName; size?: number; color?: string }) {
  return (
    <Ionicons
      name={name}
      size={size ?? iconSize.md}
      color={color ?? colors.text}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/**
 * Every screen: safe-area aware, a soft canvas, an optional header with a big labelled Back
 * button (older users miss bare chevrons), content capped at a readable width.
 */
export function Screen({
  children,
  title,
  onBack,
  scroll = true,
  large,
  testID,
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  title?: string;
  onBack?: () => void;
  scroll?: boolean;
  large?: boolean;
  testID?: string | undefined;
  /** Pull down to refresh (the screen also keeps a visible Refresh button). */
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const inner = (
    <View style={styles.content}>
      {(onBack || title) && (
        <View style={styles.header}>
          {onBack && <BackButton onPress={onBack} />}
          {title && <Title>{title}</Title>}
        </View>
      )}
      {children}
    </View>
  );
  return (
    <LargeText.Provider value={large === true}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']} testID={testID}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scrollBody}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing === true}
                  onRefresh={onRefresh}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                />
              ) : undefined
            }
          >
            {inner}
          </ScrollView>
        ) : (
          <View style={styles.scrollBody}>{inner}</View>
        )}
      </SafeAreaView>
    </LargeText.Provider>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  const s = useSizes();
  return (
    <Pressable
      testID="back"
      accessibilityRole="button"
      accessibilityLabel={t.back}
      onPress={onPress}
      hitSlop={12}
      style={({ pressed }) => [
        styles.back,
        { minHeight: s.target - 8 },
        pressed && styles.backPressed,
      ]}
    >
      <Icon name="chevron-back" color={colors.primary} />
      <Text style={[styles.backText, font(true), { fontSize: s.button }]}>{t.back}</Text>
    </Pressable>
  );
}

export function Title({ children, testID }: { children: ReactNode; testID?: string }) {
  const s = useSizes();
  return (
    <Text
      testID={testID}
      accessibilityRole="header"
      style={[styles.title, font(true), { fontSize: s.title, lineHeight: s.title * 1.25 }]}
    >
      {children}
    </Text>
  );
}

/** A section heading inside a screen. */
export function Heading({ children }: { children: ReactNode }) {
  const s = useSizes();
  return (
    <Text
      accessibilityRole="header"
      style={[styles.heading, font(true), { fontSize: s.body + 2, lineHeight: s.line + 2 }]}
    >
      {children}
    </Text>
  );
}

export function Body({
  children,
  testID,
  tone,
  muted,
  bold,
  center,
}: {
  children: ReactNode;
  testID?: string | undefined;
  tone?: Tone | undefined;
  muted?: boolean;
  bold?: boolean;
  center?: boolean;
}) {
  const s = useSizes();
  return (
    <Text
      testID={testID}
      style={[
        styles.body,
        font(bold === true),
        { fontSize: s.body, lineHeight: s.line },
        muted === true && styles.muted,
        tone !== undefined && { color: tones[tone].fg },
        center === true && styles.center,
      ]}
    >
      {children}
    </Text>
  );
}

/** Small supporting text (hints, timestamps). Still 16 dp or more. */
export function Small({
  children,
  testID,
  tone,
}: {
  children: ReactNode;
  testID?: string | undefined;
  tone?: Tone;
}) {
  const s = useSizes();
  return (
    <Text
      testID={testID}
      style={[
        styles.muted,
        font(tone !== undefined),
        { fontSize: s.small, lineHeight: s.small * 1.4 },
        tone !== undefined && { color: tones[tone].fg },
      ]}
    >
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger' | 'dangerSolid' | 'huge';

export function Button(props: {
  label: string;
  onPress: () => void;
  testID: string;
  busy?: boolean;
  disabled?: boolean;
  kind?: ButtonKind;
  icon?: IconName;
  /** Shrink to content instead of filling the row. */
  compact?: boolean;
  /** Share a row equally with its neighbours, icon above the label (rows of small actions). */
  stacked?: boolean;
}) {
  const s = useSizes();
  const kind = props.kind ?? 'primary';
  const disabled = props.disabled === true || props.busy === true;
  const look = buttonLooks[kind];
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled, busy: props.busy === true }}
      disabled={disabled}
      onPress={props.onPress}
      hitSlop={8}
      android_ripple={{ color: look.ripple }}
      style={({ pressed }) => [
        styles.button,
        { minHeight: s.target },
        look.box,
        pressed && look.pressed,
        props.compact === true && styles.compact,
        props.stacked === true && styles.stacked,
        kind === 'huge' && styles.huge,
        props.disabled === true && styles.disabled,
      ]}
    >
      {props.busy ? (
        <ActivityIndicator color={look.fg} />
      ) : (
        <View style={[styles.buttonInner, props.stacked === true && styles.stackedInner]}>
          {props.icon && (
            <Icon
              name={props.icon}
              color={look.fg}
              size={kind === 'huge' ? iconSize.xl : iconSize.md}
            />
          )}
          <Text
            style={[
              styles.buttonText,
              font(true),
              { color: look.fg, fontSize: kind === 'huge' ? 34 : s.button },
            ]}
          >
            {props.label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const buttonLooks: Record<
  ButtonKind,
  { fg: string; ripple: string; box: object; pressed: object }
> = {
  primary: {
    fg: colors.onPrimary,
    ripple: colors.primaryPressed,
    box: { backgroundColor: colors.primary },
    pressed: { backgroundColor: colors.primaryPressed },
  },
  secondary: {
    fg: colors.primary,
    ripple: colors.primarySoft,
    box: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary },
    pressed: { backgroundColor: colors.primarySoft },
  },
  quiet: {
    fg: colors.primary,
    ripple: colors.primarySoft,
    box: { backgroundColor: 'transparent' },
    pressed: { backgroundColor: colors.primarySoft },
  },
  danger: {
    fg: colors.error,
    ripple: colors.errorSoft,
    box: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.error },
    pressed: { backgroundColor: colors.errorSoft },
  },
  dangerSolid: {
    fg: colors.onPrimary,
    ripple: colors.error,
    box: { backgroundColor: colors.error },
    pressed: { opacity: 0.85 },
  },
  huge: {
    fg: colors.onPrimary,
    ripple: colors.okPressed,
    box: { backgroundColor: colors.ok },
    pressed: { backgroundColor: colors.okPressed },
  },
};

export function Field(
  props: TextInputProps & { label: string; testID: string; hint?: string; error?: string | null },
) {
  const s = useSizes();
  const { label, hint, error, style, ...input } = props;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, font(true), { fontSize: s.label }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        style={[
          styles.input,
          font(false),
          { minHeight: s.target, fontSize: s.input },
          error ? styles.inputError : null,
          style,
        ]}
        placeholderTextColor={colors.muted}
        {...input}
      />
      {hint && !error && <Small>{hint}</Small>}
      {error && (
        <View style={styles.fieldError}>
          <Icon name="alert-circle" color={colors.error} size={iconSize.sm} />
          <Body tone="error">{error}</Body>
        </View>
      )}
    </View>
  );
}

/** A white card that groups related things. A tone tints it (status, alerts). */
export function Card({
  children,
  tone,
  testID,
  role,
}: {
  children: ReactNode;
  tone?: Tone | undefined;
  testID?: string | undefined;
  role?: 'alert' | 'summary';
}) {
  return (
    <View
      testID={testID}
      accessibilityRole={role}
      style={[
        styles.card,
        tone !== undefined && { backgroundColor: tones[tone].bg, borderColor: tones[tone].fg },
      ]}
    >
      {children}
    </View>
  );
}

/** The big status at the top of a home screen: an icon in a disc, a headline, a detail line. */
export function StatusHero(props: {
  tone: Tone;
  icon: IconName;
  children: ReactNode;
  detail?: ReactNode;
  testID?: string | undefined;
}) {
  const fg = tones[props.tone].fg;
  return (
    <Card tone={props.tone} role="summary">
      <View style={styles.heroRow}>
        <View style={[styles.heroDisc, { backgroundColor: fg }]}>
          <Icon name={props.icon} color={colors.onPrimary} size={iconSize.lg} />
        </View>
        <View style={styles.flex}>
          <Body testID={props.testID} bold>
            {props.children}
          </Body>
          {props.detail}
        </View>
      </View>
    </Card>
  );
}

/** A plain message with an icon: errors, saved-offline notes, confirmations. */
export function Banner({
  tone,
  children,
  testID,
}: {
  tone: Tone;
  children: ReactNode;
  testID?: string | undefined;
}) {
  const icon: IconName =
    tone === 'ok'
      ? 'checkmark-circle'
      : tone === 'error'
        ? 'alert-circle'
        : tone === 'warn'
          ? 'warning'
          : 'information-circle';
  return (
    <View
      style={[styles.banner, { backgroundColor: tones[tone].bg }]}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
    >
      <Icon name={icon} color={tones[tone].fg} />
      <View style={styles.flex}>
        <Body testID={testID} tone={tone === 'info' ? undefined : tone}>
          {children}
        </Body>
      </View>
    </View>
  );
}

/** A tappable row that opens something: icon, label, optional detail, chevron. */
export function NavRow(props: {
  icon: IconName;
  label: string;
  detail?: string;
  onPress: () => void;
  testID: string;
  danger?: boolean;
}) {
  const s = useSizes();
  const fg = props.danger === true ? colors.error : colors.text;
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.detail ? `${props.label}, ${props.detail}` : props.label}
      onPress={props.onPress}
      android_ripple={{ color: colors.primarySoft }}
      style={({ pressed }) => [
        styles.navRow,
        { minHeight: s.target },
        pressed && styles.navRowPressed,
      ]}
    >
      <Icon name={props.icon} color={props.danger === true ? colors.error : colors.primary} />
      <View style={styles.flex}>
        <Text style={[font(true), { color: fg, fontSize: s.body, lineHeight: s.line }]}>
          {props.label}
        </Text>
        {props.detail && <Small>{props.detail}</Small>}
      </View>
      <Icon name="chevron-forward" color={colors.muted} size={iconSize.sm} />
    </Pressable>
  );
}

/** A row in a list: text on the left, optional actions below or beside. */
export function Row(props: { children: ReactNode; action?: ReactNode; testID?: string }) {
  return (
    <View testID={props.testID} style={styles.row}>
      <View style={styles.rowText}>{props.children}</View>
      {props.action}
    </View>
  );
}

/** A small labelled status pill. Always text, never colour alone. */
export function Pill({ tone, label, icon }: { tone: Tone; label: string; icon?: IconName }) {
  const s = useSizes();
  return (
    <View style={[styles.pill, { backgroundColor: tones[tone].bg }]}>
      {icon && <Icon name={icon} color={tones[tone].fg} size={iconSize.sm} />}
      <Text style={[styles.pillText, font(true), { color: tones[tone].fg, fontSize: s.small }]}>
        {label}
      </Text>
    </View>
  );
}

/** One-of-many choice shown as large chips (language, repeat). */
export function Choice<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
  label: string;
}) {
  const s = useSizes();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={props.label} testID={props.testID}>
      <View style={styles.choices}>
        {props.options.map((o) => {
          const selected = o.value === props.value;
          return (
            <Pressable
              key={o.value}
              testID={`${props.testID}-${o.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={o.label}
              onPress={() => props.onChange(o.value)}
              hitSlop={4}
              style={({ pressed }) => [
                styles.chip,
                { minHeight: s.target - 8 },
                selected && styles.chipOn,
                pressed && !selected && styles.chipPressed,
              ]}
            >
              {selected && <Icon name="checkmark" color={colors.onPrimary} size={iconSize.sm} />}
              <Text
                style={[
                  font(true),
                  { fontSize: s.button, color: selected ? colors.onPrimary : colors.primary },
                ]}
              >
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Vertical stack with consistent gaps. */
export function Stack({ children, gap }: { children: ReactNode; gap?: keyof typeof space }) {
  return <View style={{ gap: space[gap ?? 'md'] }}>{children}</View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scrollBody: {
    flexGrow: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xxxl,
  },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: space.lg },
  header: { gap: space.sm, marginBottom: space.xs },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space.xs,
    paddingRight: space.md,
    paddingLeft: space.xs,
    marginLeft: -space.sm,
    borderRadius: radius.sm,
  },
  backPressed: { backgroundColor: colors.primarySoft },
  backText: { color: colors.primary },
  title: { color: colors.text },
  heading: { color: colors.text, marginTop: space.sm },
  body: { color: colors.text },
  muted: { color: colors.muted },
  center: { textAlign: 'center' },
  flex: { flex: 1, gap: space.xs },
  button: {
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    overflow: 'hidden',
  },
  compact: { alignSelf: 'flex-start', paddingHorizontal: space.lg },
  stacked: { flex: 1, minWidth: 0, paddingHorizontal: space.xs, paddingVertical: space.sm },
  stackedInner: { flexDirection: 'column', gap: 2 },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonText: { textAlign: 'center', flexShrink: 1 },
  huge: {
    minHeight: 220,
    borderRadius: radius.lg + 8,
    marginVertical: space.sm,
    ...Platform.select({
      ios: {
        shadowColor: colors.ok,
        shadowOpacity: 0.3,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
      },
      default: { elevation: 6 },
    }),
  },
  disabled: { opacity: 0.45 },
  field: { gap: space.sm },
  label: { color: colors.text },
  input: {
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: space.lg,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.error },
  fieldError: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: space.lg,
    gap: space.md,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  heroDisc: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  navRowPressed: { backgroundColor: colors.primarySoft },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  rowText: { flex: 1, minWidth: 160, gap: space.xs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
  },
  pillText: { flexShrink: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary },
  chipPressed: { backgroundColor: colors.primarySoft },
});

/** A group of NavRows inside one card, with hairlines between them. */
export function NavGroup({ children }: { children: ReactNode }) {
  return <View style={navGroup.box}>{children}</View>;
}
const navGroup = StyleSheet.create({
  box: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
});

/** A large tick box with its label as part of the target (consent, medicine check). */
export function Checkbox(props: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  testID: string;
}) {
  const s = useSizes();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: props.checked }}
      accessibilityLabel={props.label}
      onPress={props.onToggle}
      hitSlop={4}
      style={({ pressed }) => [
        checkbox.row,
        { minHeight: s.target },
        props.checked && checkbox.rowOn,
        pressed && checkbox.pressed,
      ]}
    >
      <View style={[checkbox.box, props.checked && checkbox.boxOn]}>
        {props.checked && <Icon name="checkmark" color={colors.onPrimary} size={iconSize.md} />}
      </View>
      <Text style={[checkbox.text, font(true), { fontSize: s.body, lineHeight: s.line }]}>
        {props.label}
      </Text>
    </Pressable>
  );
}
const checkbox = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pressed: { backgroundColor: colors.primarySoft },
  box: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { flex: 1, color: colors.text },
});

/** An icon-only control (header actions). Always has a spoken label and a 48 dp target. */
export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hitSlop={8}
      style={({ pressed }) => [iconButton.box, pressed && iconButton.pressed]}
    >
      <Icon name={props.icon} color={colors.primary} size={iconSize.lg - 4} />
    </Pressable>
  );
}
const iconButton = StyleSheet.create({
  box: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  pressed: { backgroundColor: colors.primarySoft },
});
