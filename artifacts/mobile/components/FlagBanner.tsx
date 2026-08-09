import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import type { DetectedFlag } from '@/lib/detectionEngine';

interface FlagBannerProps {
  flag: DetectedFlag;
  onDismiss: () => void;
}

/**
 * In-call warning card. Slides down from the top of the transcript area and is
 * kept on screen by the parent for at least four seconds before it can be
 * replaced by the next flag in the queue.
 */
export function FlagBanner({ flag, onDismiss }: FlagBannerProps) {
  const colors = useColors();
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.back(1.4)),
      useNativeDriver: true,
    }).start();
  }, [flag, anim]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-24, 0],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: '#2A1215',
          borderColor: 'rgba(239, 68, 68, 0.5)',
          borderRadius: colors.radius,
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      <View
        style={[styles.iconWrap, { backgroundColor: colors.destructiveSoft }]}
      >
        <Feather name="alert-triangle" size={18} color={colors.destructive} />
      </View>

      <View style={styles.body}>
        <Text style={[styles.label, { color: colors.destructive }]}>
          {flag.label.toUpperCase()}
        </Text>
        <Text style={[styles.action, { color: colors.foreground }]}>
          {flag.action}
        </Text>
      </View>

      <Pressable
        onPress={onDismiss}
        hitSlop={12}
        testID="dismiss-flag"
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <Feather name="x" size={16} color={colors.mutedForeground} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#EF4444',
        shadowOpacity: 0.35,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 8 },
      },
      android: { elevation: 8 },
      default: {},
    }),
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 4,
  },
  label: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11,
    letterSpacing: 1,
  },
  action: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
  },
  close: {
    padding: 2,
  },
  pressed: {
    opacity: 0.5,
  },
});
