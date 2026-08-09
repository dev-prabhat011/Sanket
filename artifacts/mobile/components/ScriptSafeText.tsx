import React from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

/** Devanagari Unicode block, plus the extended block used for rare glyphs. */
const DEVANAGARI = /[\u0900-\u097F\uA8E0-\uA8FF]/;

export function containsDevanagari(value: unknown): boolean {
  if (typeof value === 'string') return DEVANAGARI.test(value);
  if (Array.isArray(value)) return value.some(containsDevanagari);
  return false;
}

/**
 * Text that renders Devanagari correctly.
 *
 * The app's Inter faces carry no Devanagari glyphs, so a Hindi string styled
 * with `fontFamily: 'Inter_*'` renders as empty tofu boxes on Android. When the
 * content contains Devanagari this component drops `fontFamily` so the platform
 * falls back to its own Devanagari face (Noto Sans Devanagari on Android,
 * Kohinoor Devanagari on iOS), and maps the Inter weight onto `fontWeight` so
 * the visual hierarchy survives the substitution.
 *
 * Latin content passes through completely untouched, so this is safe to use on
 * any string whose script is not known ahead of time — a transcript line, for
 * example, which may be Hindi on one call and English on the next.
 */
export function ScriptSafeText({ style, children, ...rest }: TextProps) {
  if (!containsDevanagari(children)) {
    return (
      <Text style={style} {...rest}>
        {children}
      </Text>
    );
  }

  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const { fontFamily, ...withoutFamily } = flat;

  // An explicit fontWeight always wins; only infer one from the dropped Inter
  // face when the caller did not set a weight of its own.
  const fontWeight = withoutFamily.fontWeight ?? weightFor(fontFamily);

  return (
    <Text
      style={[withoutFamily, fontWeight ? { fontWeight } : null]}
      {...rest}
    >
      {children}
    </Text>
  );
}

/** Preserve the weight Inter would have applied once the family is dropped. */
function weightFor(fontFamily: string | undefined): TextStyle['fontWeight'] {
  if (!fontFamily) return undefined;
  if (fontFamily.includes('700') || fontFamily.includes('Bold')) return '700';
  if (fontFamily.includes('600') || fontFamily.includes('SemiBold')) return '600';
  if (fontFamily.includes('500') || fontFamily.includes('Medium')) return '500';
  return '400';
}
