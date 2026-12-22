/** Design tokens from the CallsFlow mobile design (390 × 844 artboards). */
export const colors = {
  bg: '#0e0e0e',
  tabBar: '#121212',
  card: '#151515',
  card2: '#1e1e1e',
  soft: '#222222',
  track: '#1a1a1a',
  line: 'rgba(255,255,255,0.08)',
  lineSoft: 'rgba(255,255,255,0.07)',
  lineStrong: 'rgba(255,255,255,0.16)',
  text: '#ffffff',
  textDim: '#d9d6d6',
  sub: '#adaaaa',
  label: '#9a9a9a',
  green: '#25f425',
  greenDim: 'rgba(37,244,37,0.14)',
  onGreen: '#0b0b0b',
  red: '#ff8a6e',
  redDim: 'rgba(255,115,81,0.16)',
  redButton: '#e5482d',
  yellow: '#ffcf33',
  yellowDim: 'rgba(255,207,51,0.14)',
  cyan: '#5fd9ff',
  cyanDim: 'rgba(0,227,253,0.14)',
  avatar: '#2a2a2a',
  switchOff: '#3a3a3a',
  scrim: 'rgba(0,0,0,0.6)',
} as const;

export type Tone = 'green' | 'red' | 'yellow' | 'cyan' | 'neutral';

export const tones: Record<Tone, { fg: string; bg: string }> = {
  green: { fg: colors.green, bg: colors.greenDim },
  red: { fg: colors.red, bg: colors.redDim },
  yellow: { fg: colors.yellow, bg: colors.yellowDim },
  cyan: { fg: colors.cyan, bg: colors.cyanDim },
  neutral: { fg: colors.textDim, bg: colors.soft },
};

export const fonts = {
  regular: 'Outfit_400Regular',
  medium: 'Outfit_500Medium',
  semibold: 'Outfit_600SemiBold',
  bold: 'Outfit_700Bold',
} as const;

export type Weight = '400' | '500' | '600' | '700';

export const fontFor = (weight: Weight = '400') =>
  weight === '700' ? fonts.bold : weight === '600' ? fonts.semibold : weight === '500' ? fonts.medium : fonts.regular;

export const radius = { sm: 12, md: 14, lg: 16, xl: 20, sheet: 28 } as const;
export const space = { screen: 20, gap: 16 } as const;
