export interface AppTheme {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  positive: string;
  positiveSoft: string;
  negative: string;
  negativeSoft: string;
  warning: string;
  warningSoft: string;
}

export const LightTheme: AppTheme = {
  isDark: false,
  bg: '#F4F7F6',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2F1',
  border: '#E2E8E6',
  text: '#111827',
  textMuted: '#6B7280',
  primary: '#1CC29F',
  primarySoft: '#E3F8F3',
  primaryText: '#FFFFFF',
  positive: '#159E82',
  positiveSoft: '#E3F8F3',
  negative: '#E05221',
  negativeSoft: '#FEECE5',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
};

// Splitwise-inspired dark theme (charcoal surfaces, #1CC29F mint-teal, #FF652F coral-orange)
export const DarkTheme: AppTheme = {
  isDark: true,
  bg: '#121212',
  surface: '#1C1C1E',
  surfaceAlt: '#262629',
  border: '#323236',
  text: '#F4F4F5',
  textMuted: '#9CA3AF',
  primary: '#1CC29F',
  primarySoft: '#13302A',
  primaryText: '#06211B',
  positive: '#1CC29F',
  positiveSoft: '#13302A',
  negative: '#FF652F',
  negativeSoft: '#3A1E14',
  warning: '#F59E0B',
  warningSoft: '#38280E',
};

export function useAppTheme(): AppTheme {
  return DarkTheme;
}

export const MAX_WEB_WIDTH = 720;
