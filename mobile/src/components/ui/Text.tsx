import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { colors, fontFor, type Weight } from '@/theme';

export type TProps = TextProps & {
  size?: number;
  weight?: Weight;
  color?: string;
  /** Fixed-width digits for timers, money and counts. */
  tabular?: boolean;
  center?: boolean;
  lh?: number;
  upper?: boolean;
};

/** App text: Outfit, white by default. */
export function T({ size = 16, weight = '400', color = colors.text, tabular, center, lh, upper, style, ...rest }: TProps) {
  const base: TextStyle = {
    fontFamily: fontFor(weight),
    fontSize: size,
    color,
    ...(lh ? { lineHeight: Math.round(size * lh) } : null),
    ...(tabular ? { fontVariant: ['tabular-nums'] } : null),
    ...(center ? { textAlign: 'center' } : null),
    ...(upper ? { textTransform: 'uppercase', letterSpacing: size * 0.08 } : null),
  };
  return <RNText allowFontScaling maxFontSizeMultiplier={1.3} {...rest} style={[base, style]} />;
}
