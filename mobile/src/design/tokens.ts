import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/** Strict 4pt spacing grid across all XBoard mobile screens. */
export const SPACE = {
  xxs: 4,
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/** Unified corner-radius scale. */
export const RADIUS = {
  xs: 6,
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  sheet: 24,
  full: 999,
} as const;

/** Standardized interactive control heights. */
export const CONTROL_HEIGHT = {
  sm: 32,
  md: 38,
  lg: 44,
  header: 48,
  tabCapsule: 58,
} as const;

/** Display weight tuned per platform: crisp 700 on iOS PingFang/SF, clean 600 on Android/Web to prevent CJK faux-bold. */
const DISPLAY_WEIGHT =
  Platform.select<'600' | '700'>({ ios: '700', default: '600' }) ?? '600';

/** Semantic CJK + Latin typography ramp with optical breathing & zero faux-bold. */
export const TYPE = {
  titleLg: {
    fontSize: 24,
    lineHeight: 31,
    fontWeight: DISPLAY_WEIGHT,
    letterSpacing: -0.2,
  } satisfies TextStyle,
  title: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: DISPLAY_WEIGHT,
    letterSpacing: -0.15,
  } satisfies TextStyle,
  headline: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: 0,
  } satisfies TextStyle,
  body: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '400',
    letterSpacing: 0,
  } satisfies TextStyle,
  callout: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0,
  } satisfies TextStyle,
  subhead: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: 0,
  } satisfies TextStyle,
  caption: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    letterSpacing: 0.05,
  } satisfies TextStyle,
  micro: {
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: '500',
    letterSpacing: 0.15,
  } satisfies TextStyle,
} as const;

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ['tabular-nums'],
};

/** Zero-bloat native technical monospace for HEX, EXIF specs, URLs, durations, and counters. */
export const MONO_FONT: TextStyle = {
  fontFamily: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    web: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  }),
  fontVariant: ['tabular-nums'],
};

/** Unified spring & timing physics shared across all transitions. */
export const MOTION = {
  nativeDriver: Platform.OS !== 'web',
  spring: {
    press: { stiffness: 480, damping: 32, mass: 0.65 },
    tab: { stiffness: 340, damping: 28, mass: 0.8 },
    sheet: { stiffness: 320, damping: 30, mass: 0.9 },
    toggle: { stiffness: 420, damping: 28, mass: 0.7 },
    toast: { stiffness: 360, damping: 28, mass: 0.75 },
  },
  duration: {
    fast: 140,
    normal: 210,
    slow: 260,
  },
} as const;

/** Elevation presets for glass bars, floating sheets, and thumbs. */
export const SHADOW = {
  glassLight: {
    shadowColor: '#000000',
    shadowOpacity: 0.11,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  } satisfies ViewStyle,
  glassDark: {
    shadowColor: '#000000',
    shadowOpacity: 0.48,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  } satisfies ViewStyle,
  thumb: {
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  } satisfies ViewStyle,
  sheet: {
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: -8 },
    elevation: 20,
  } satisfies ViewStyle,
  primaryBtn: {
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  } satisfies ViewStyle,
} as const;
