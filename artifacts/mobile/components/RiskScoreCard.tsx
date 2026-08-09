import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react-native';
import { RiskMeter } from '@/components/RiskMeter';
import {
  CLASSIFICATION_LABEL,
  type RiskClassification,
} from '@/lib/callerReputation';

interface RiskScoreCardProps {
  /** 0 - 100. `null` renders the "risk analysis unavailable" state. */
  score: number | null;
  classification: RiskClassification | null;
  /** One-line verdict shown under the meter. */
  caption?: string;
  size?: 'compact' | 'large';
}

/**
 * The single place risk is rendered as a score.
 *
 * Every screen that needs to show "how risky is this caller" uses this
 * component — it owns the classification label, the large NN / 100 readout and
 * the animated meter (reused from `RiskMeter`), so the visual language cannot
 * drift between screens.
 */
export function RiskScoreCard({
  score,
  classification,
  caption,
  size = 'large',
}: RiskScoreCardProps) {
  const colors = useColors();
  const large = size === 'large';

  const accent =
    classification === 'LIKELY_FRAUD'
      ? colors.destructive
      : classification === 'SUSPICIOUS'
        ? colors.warning
        : classification === 'SAFE'
          ? colors.success
          : colors.mutedForeground;

  const soft =
    classification === 'LIKELY_FRAUD'
      ? colors.destructiveSoft
      : classification === 'SUSPICIOUS'
        ? colors.warningSoft
        : classification === 'SAFE'
          ? colors.successSoft
          : colors.elevated;

  const Icon =
    classification === 'SAFE'
      ? ShieldCheck
      : classification === null
        ? ShieldQuestion
        : ShieldAlert;

  /* --------------------------------------------- unverifiable caller state */
  if (score === null || classification === null) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderRadius: colors.radius,
          },
        ]}
      >
        <View style={styles.headRow}>
          <View style={[styles.iconWrap, { backgroundColor: colors.elevated }]}>
            <ShieldQuestion size={18} color={colors.mutedForeground} />
          </View>
          <Text
            style={[styles.unavailable, { color: colors.foreground }]}
            testID="risk-unavailable"
          >
            Risk analysis unavailable
          </Text>
        </View>
        {caption ? (
          <Text style={[styles.caption, { color: colors.mutedForeground }]}>
            {caption}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: accent + '55',
          borderRadius: colors.radius,
        },
      ]}
      testID="risk-score-card"
    >
      <View style={styles.headRow}>
        <View style={[styles.iconWrap, { backgroundColor: soft }]}>
          <Icon size={18} color={accent} />
        </View>
        <Text
          style={[
            styles.classification,
            { color: accent, fontSize: large ? 17 : 14 },
          ]}
          testID="risk-classification"
        >
          {CLASSIFICATION_LABEL[classification]}
        </Text>

        <View style={styles.scoreRow}>
          <Text
            style={[
              styles.score,
              { color: colors.foreground, fontSize: large ? 38 : 26 },
            ]}
            testID="risk-score"
          >
            {Math.round(score)}
          </Text>
          <Text
            style={[
              styles.scoreMax,
              { color: colors.mutedForeground, fontSize: large ? 15 : 12 },
            ]}
          >
            / 100
          </Text>
        </View>
      </View>

      <RiskMeter score={score} trackHeight={large ? 12 : 8} />

      {caption ? (
        <Text style={[styles.caption, { color: colors.mutedForeground }]}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  classification: {
    flex: 1,
    fontFamily: 'Inter_700Bold',
    letterSpacing: 1.1,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  score: {
    fontFamily: 'Inter_700Bold',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  scoreMax: {
    fontFamily: 'Inter_500Medium',
  },
  unavailable: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
  },
  caption: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
  },
});
