import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { LinearGradient } from 'expo-linear-gradient';

interface RiskMeterProps {
  /** 0 - 100 */
  score: number;
}

function riskLabel(score: number): string {
  if (score >= 50) return 'High risk';
  if (score >= 25) return 'Suspicious';
  return 'Looks safe';
}

/**
 * Pill-shaped 0-100 risk bar. The fill is a clipped window over a full-width
 * green -> amber -> red gradient, so the visible color advances through the
 * spectrum as the score climbs (rather than the whole bar changing tint).
 */
export function RiskMeter({ score }: RiskMeterProps) {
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

  const accent =
    score >= 50
      ? colors.destructive
      : score >= 25
        ? colors.warning
        : colors.success;

  return (
    <View style={styles.wrapper}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.mutedForeground }]}>
          FRAUD RISK
        </Text>
        <View style={styles.scoreRow}>
          <Text style={[styles.status, { color: accent }]}>
            {riskLabel(score)}
          </Text>
          <Text style={[styles.score, { color: colors.foreground }]}>
            {Math.round(score)}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.track,
          { backgroundColor: colors.elevated, borderColor: colors.border },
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    letterSpacing: 1.4,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  status: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
  },
  score: {
    fontFamily: 'Inter_700Bold',
    fontSize: 22,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 14,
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
