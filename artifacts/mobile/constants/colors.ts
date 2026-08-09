/**
 * CallShield design tokens.
 *
 * The app is dark-only by design (it mimics a phone dialer's in-call UI),
 * so the `light` and `dark` palettes intentionally resolve to the same values.
 */

const palette = {
  // Legacy aliases kept for scaffold components
  text: '#E8ECF4',
  tint: '#3B82F6',

  // Core surfaces
  background: '#0B0E14',
  foreground: '#E8ECF4',

  // Cards / elevated surfaces
  card: '#131926',
  cardForeground: '#E8ECF4',
  elevated: '#1A2130',

  // Primary action color
  primary: '#3B82F6',
  primaryForeground: '#FFFFFF',
  primarySoft: 'rgba(59, 130, 246, 0.16)',

  // Secondary surfaces
  secondary: '#1A2130',
  secondaryForeground: '#E8ECF4',

  // Muted / subdued elements
  muted: '#1A2130',
  mutedForeground: '#7C8798',

  // Accent highlights
  accent: '#1F2A3C',
  accentForeground: '#E8ECF4',

  // Status colors
  destructive: '#EF4444',
  destructiveForeground: '#FFFFFF',
  destructiveSoft: 'rgba(239, 68, 68, 0.14)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.14)',

  // Borders and inputs
  border: '#222B3B',
  input: '#222B3B',
} as const;

const colors = {
  light: palette,
  dark: palette,
  radius: 16,
};

export default colors;
