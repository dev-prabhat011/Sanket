import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { avatarColor, initialsFor } from '@/lib/contacts';

interface AvatarProps {
  label: string;
  size?: number;
  /** Overrides the deterministic color (used for the flagged in-call avatar). */
  color?: string;
}

export function Avatar({ label, size = 48, color }: AvatarProps) {
  const background = color ?? avatarColor(label);
  const initials = initialsFor(label);

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: background,
        },
      ]}
    >
      <Text
        style={[styles.text, { fontSize: size * 0.36 }]}
        numberOfLines={1}
        allowFontScaling={false}
      >
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.5,
  },
});
