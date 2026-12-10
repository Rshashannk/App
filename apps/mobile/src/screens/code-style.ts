import type { TextStyle } from 'react-native';

/** One-time codes: big, spaced digits that are easy to read back and type. */
export const codeStyle: TextStyle = {
  fontSize: 32,
  letterSpacing: 8,
  textAlign: 'center',
  fontVariant: ['tabular-nums'],
};
