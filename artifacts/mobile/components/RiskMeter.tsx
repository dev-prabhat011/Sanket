import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { LinearGradient } from 'expo-linear-gradient';

interface RiskMeterProps {
  /** 0 - 100 */
  score: number;
  /** Height of the bar. */
  trackHeight?: number;
}

/**
 * Pill-shaped 0-100 risk bar. The fill is a clipped window over a full-width
 * green -> amber -> red gradient, so the visible color advances through the
 * spectrum as the score climbs (rather than the whole bar changing tint).
 *
 * This component is the bar and nothing else — it deliberately owns no labels
 * and no thresholds. `RiskScoreCard` wraps it with the score readout and the
 * classification label, which come from `callerReputation`, so there is exactly
 * one place in the app that decides what a given score is called.
 */
export function RiskMeter({ score, trackHeight = 12 }: RiskMeterProps) {
  const colors = useColors();
  const [trackWidth, setTrackWidth] = useState<number>(0);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: Math.max(0, Math.min(100, score)) / 100,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [score, progress]);

  const fillWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, trackWidth],
  });

  return (
    <View
      style={[
        styles.track,
        {
          height: trackHeight,
          backgroundColor: colors.elevated,
          borderColor: colors.border,
        },
      ]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View style={[styles.fill, { width: fillWidth }]}>
        {trackWidth > 0 ? (
          <LinearGradient
            colors={['#22C55E', '#84CC16', '#F59E0B', '#EF4444']}
            locations={[0, 0.35, 0.62, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={{ width: trackWidth, height: '100%' }}
          />
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
});
