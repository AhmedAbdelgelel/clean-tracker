import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useI18n } from '../i18n/I18nContext';
import { useTheme } from '../theme/ThemeContext';
import { font } from '../theme/tokens';
import { Text } from './ui';

/**
 * CleanTrack mark: the housekeeping door-hanger tag with a check — every room has its own tag,
 * and scanning it is the proof of cleaning. Yellow is the wet-floor caution colour.
 * The tile is lifted to #26292E in dark mode so it does not merge into the background.
 */
export function Logo({ size = 28, dark = false }: { size?: number; dark?: boolean }): React.JSX.Element {
  const tile = dark ? '#26292E' : '#16181B';
  return (
    <Svg width={size} height={size} viewBox="0 0 36 36" accessibilityLabel="CleanTrack" accessibilityRole="image">
      <Rect width={36} height={36} rx={9} fill={tile} />
      <Path d="M14 5h8a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" fill="#F5C518" />
      <Circle cx={18} cy={11} r={3.2} fill={tile} />
      <Rect x={18} y={10.2} width={9} height={1.6} fill={tile} />
      <Path d="m13.8 21.6 3 3 5.4-6" fill="none" stroke={tile} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Mark + wordmark on one small line. */
export function Brand(): React.JSX.Element {
  const { c, isDark } = useTheme();
  const { row } = useI18n();
  return (
    <View style={{ flexDirection: row, alignItems: 'center', gap: 9 }}>
      <Logo size={28} dark={isDark} />
      <Text style={{ fontFamily: font.bold, fontSize: 17, letterSpacing: -0.34, color: c.ink }}>CleanTrack</Text>
    </View>
  );
}
