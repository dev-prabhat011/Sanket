import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react-native';
import {
  CLASSIFICATION_LABEL,
  type RiskClassification,
} from '@/lib/callerReputation';

interface RiskBadgeProps {
  classification: RiskClassification;
  /** Shown after the label as `LABEL · 91`. Omit when there is no score. */
  score?: number | null;
  /** Override the classification label, e.g. "Trusted" in Contacts. */
  label?: string;
  /** Smaller variant for dense lists. */
  compact?: boolean;
}

/**
 * The compact, inline form of a risk verdict.
 *
 * `RiskScoreCard` is the full-size readout; this is its one-line sibling for
 * list rows. Both take their label from `CLASSIFICATION_LABEL` and their colour
 * from the same classification, so a caller reads identically everywhere.
 */
export function RiskBadge({
  classification,
  score,
  label,
  compact = false,
}: RiskBadgeProps) {
  const colors = useColors();

  const accent =
    classification === 'LIKELY_FRAUD'
      ? colors.destructive
      : classification === 'SUSPICIOUS'
        ? colors.warning
        : colors.success;

  const soft =
    classification === 'LIKELY_FRAUD'
      ? colors.destructiveSoft
      : classification === 'SUSPICIOUS'
        ? colors.warningSoft
        : colors.successSoft;

  const Icon =
    classification === 'SAFE'
      ? ShieldCheck
      : classification === 'SUSPICIOUS'
        ? ShieldQuestion
        : ShieldAlert;

  const text =
    (label ?? CLASSIFICATION_LABEL[classification]) +
    (score === null || score === undefined ? '' : ` · ${Math.round(score)}`);

  return (
    <View
      style={[
        styles.badge,
        compact && styles.badgeCompact,
        { backgroundColor: soft },
      ]}
      testID={`risk-badge-${classification}`}
    >
      <Icon size={compact ? 10 : 11} color={accent} />
      <Text
        numberOfLines={1}
        style={[
          styles.text,
          compact && styles.textCompact,
          { color: accent },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeCompact: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 3,
  },
  text: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    letterSpacing: 0.3,
  },
  textCompact: {
    fontSize: 9.5,
    letterSpacing: 0.2,
  },
});
