import type { ColorSchemeName } from 'react-native';

import type { ThemeMode } from './types';

export interface Palette {
  isDark: boolean;
  bg: string;
  surface: string;
  groupSurface: string;
  card: string;
  text: string;
  muted: string;
  subtle: string;
  border: string;
  focusBorder: string;
  primary: string;
  primaryFg: string;
  btnSecondary: string;
  btnSecondaryBorder: string;
  btnSecondaryTopBorder: string;
  btnOutlineBorder: string;
  chipBg: string;
  chipMutedBg: string;
  chipSelectedSoft: string;
  chipSelectedBorder: string;
  divider: string;
  dividerSubtle: string;
  segmentTrack: string;
  segmentThumb: string;
  segmentThumbBorder: string;
  grabber: string;
  tabInactive: string;
  pillBg: string;
  info: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  hairline: string;
  backdrop: string;
  glassBg: string;
}

export const LIGHT_PALETTE: Palette = {
  isDark: false,
  bg: '#FFFFFF',
  surface: '#F3F3F5',
  groupSurface: '#F6F6F8',
  card: '#FFFFFF',
  text: '#000000',
  muted: '#58585E',
  subtle: '#737378',
  border: '#EBEBED',
  focusBorder: 'rgba(0, 0, 0, 0.38)',
  primary: '#0D0D0F',
  primaryFg: '#FFFFFF',
  btnSecondary: '#F1F1F4',
  btnSecondaryBorder: 'rgba(0, 0, 0, 0.04)',
  btnSecondaryTopBorder: 'rgba(0, 0, 0, 0.04)',
  btnOutlineBorder: 'rgba(0, 0, 0, 0.12)',
  chipBg: '#F2F2F5',
  chipMutedBg: 'rgba(0, 0, 0, 0.04)',
  chipSelectedSoft: 'rgba(0, 0, 0, 0.065)',
  chipSelectedBorder: 'rgba(0, 0, 0, 0.24)',
  divider: 'rgba(0, 0, 0, 0.075)',
  dividerSubtle: 'rgba(0, 0, 0, 0.045)',
  segmentTrack: '#F2F2F5',
  segmentThumb: '#FFFFFF',
  segmentThumbBorder: 'rgba(0, 0, 0, 0.05)',
  grabber: 'rgba(0, 0, 0, 0.16)',
  tabInactive: '#6E6E73',
  pillBg: '#F2F2F4',
  info: '#0071E3',
  success: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.12)',
  danger: '#D70015',
  dangerSoft: 'rgba(215, 0, 21, 0.10)',
  hairline: 'rgba(0, 0, 0, 0.08)',
  backdrop: 'rgba(0, 0, 0, 0.35)',
  glassBg: 'rgba(255, 255, 255, 0.94)',
};

export const DARK_PALETTE: Palette = {
  isDark: true,
  bg: '#101010',
  surface: '#1C1C1F',
  groupSurface: '#18181B',
  card: '#18181A',
  text: '#F3F5F7',
  muted: '#A1A1A6',
  subtle: '#8E8E93',
  border: '#262629',
  focusBorder: 'rgba(255, 255, 255, 0.42)',
  primary: '#FFFFFF',
  primaryFg: '#101010',
  btnSecondary: 'rgba(255, 255, 255, 0.10)',
  btnSecondaryBorder: 'rgba(255, 255, 255, 0.08)',
  btnSecondaryTopBorder: 'rgba(255, 255, 255, 0.14)',
  btnOutlineBorder: 'rgba(255, 255, 255, 0.16)',
  chipBg: 'rgba(255, 255, 255, 0.075)',
  chipMutedBg: 'rgba(255, 255, 255, 0.06)',
  chipSelectedSoft: 'rgba(255, 255, 255, 0.14)',
  chipSelectedBorder: 'rgba(255, 255, 255, 0.30)',
  divider: 'rgba(255, 255, 255, 0.09)',
  dividerSubtle: 'rgba(255, 255, 255, 0.055)',
  segmentTrack: '#18181B',
  segmentThumb: '#2C2C30',
  segmentThumbBorder: 'rgba(255, 255, 255, 0.11)',
  grabber: 'rgba(255, 255, 255, 0.24)',
  tabInactive: '#98989F',
  pillBg: '#1D1D20',
  info: '#0A84FF',
  success: '#4ADE80',
  successSoft: 'rgba(74, 222, 128, 0.14)',
  danger: '#FF6961',
  dangerSoft: 'rgba(255, 105, 97, 0.14)',
  hairline: 'rgba(255, 255, 255, 0.12)',
  backdrop: 'rgba(0, 0, 0, 0.6)',
  glassBg: 'rgba(16, 16, 16, 0.94)',
};

export {
  CONTROL_HEIGHT,
  MOTION,
  RADIUS,
  SHADOW,
  SPACE,
  TABULAR_NUMS,
  TYPE,
} from './design/tokens';

export function resolvePalette(
  mode: ThemeMode,
  systemScheme: ColorSchemeName | null | undefined,
): Palette {
  if (mode === 'dark') return DARK_PALETTE;
  if (mode === 'light') return LIGHT_PALETTE;
  return systemScheme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}
