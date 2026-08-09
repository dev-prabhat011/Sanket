import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { ShieldCheck } from 'lucide-react-native';

export interface ProtectionStats {
  /** Calls CallShield was able to assess (reputation match or screened call). */
  analyzed: number;
  /** Assessed calls that landed in the likely-fraud range. */
  threats: number;
  /** Assessed calls that came back safe. */
  cleared: number;
}

/**
 * Recents header card: the one-glance answer to "is CallShield working?".
 *
 * Every number here is counted from the actual call log by the caller (see
 * `assessCall` in the Recents screen) — this component only lays them out.
 */
export function ProtectionSummary({ stats }: { stats: ProtectionStats }) {
  const colors = useColors();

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
      testID="protection-summary"
    >
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: colors.successSoft }]}>
          <ShieldCheck size={17} color={colors.success} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.foreground }]}>
            Your calls are protected
          </Text>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
            Every caller is checked against on-device reputation data
          </Text>
        </View>
      </View>

      <View style={[styles.stats, { borderTopColor: colors.border }]}>
        <Stat
          label="Analyzed"
          value={stats.analyzed}
          color={colors.foreground}
          testID="stat-analyzed"
        />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Stat
          label="Threats"
          value={stats.threats}
          color={stats.threats > 0 ? colors.destructive : colors.foreground}
          testID="stat-threats"
        />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Stat
          label="Cleared"
          value={stats.cleared}
          color={stats.cleared > 0 ? colors.success : colors.foreground}
          testID="stat-cleared"
        />
      </View>
    </View>
  );
}

function Stat({
  label,
  value,
  color,
  testID,
}: {
  label: string;
  value: number;
  color: string;
  testID: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color }]} testID={testID}>
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 16.5,
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 11,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  statLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10.5,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginVertical: 2,
  },
});
