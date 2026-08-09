import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from 'lucide-react-native';
import { Avatar } from '@/components/Avatar';
import { RiskBadge } from '@/components/RiskBadge';
import { assessCall } from '@/lib/callerReputation';
import type { CallRecord } from '@/lib/callStorage';
import { formatDurationLabel, formatShortTimestamp } from '@/lib/format';

interface CallRowProps {
  call: CallRecord;
  onPress: () => void;
}

export function CallRow({ call, onPress }: CallRowProps) {
  const colors = useColors();
  const missed = call.direction === 'missed';

  // Same assessment the caller report renders, so the badge on this row and
  // the score on the detail screen can never disagree. Calls the app has no
  // data for stay unscored and render as an ordinary call-log row.
  const assessment = useMemo(
    () =>
      assessCall({
        number: call.number,
        name: call.name,
        analyzed: call.analyzed,
        transcriptScore: call.riskScore,
        transcriptFlags: call.flags,
      }),
    [call],
  );

  const classification = assessment.scored ? assessment.classification : null;
  const fraud = classification === 'LIKELY_FRAUD';
  const display = call.name ?? assessment.displayName;

  const DirectionIcon = call.direction === 'outgoing' ? ArrowUpRight : ArrowDownLeft;
  const directionColor = missed ? colors.destructive : colors.mutedForeground;

  return (
    <Pressable
      onPress={onPress}
      testID={`call-row-${call.id}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.card,
          borderColor: fraud ? 'rgba(239,68,68,0.35)' : colors.border,
          borderRadius: colors.radius,
        },
        pressed && styles.pressed,
      ]}
    >
      <Avatar label={display} size={46} color={fraud ? '#7F1D1D' : undefined} />

      <View style={styles.body}>
        <Text
          numberOfLines={1}
          style={[
            styles.name,
            { color: missed ? colors.destructive : colors.foreground },
          ]}
        >
          {display}
        </Text>

        <View style={styles.metaRow}>
          <DirectionIcon size={13} color={directionColor} />
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {call.direction === 'missed'
              ? 'Missed'
              : formatDurationLabel(call.durationSec)}
          </Text>
          <View style={[styles.dot, { backgroundColor: colors.border }]} />
          <Text
            numberOfLines={1}
            style={[styles.meta, { color: colors.mutedForeground }]}
          >
            {call.number}
          </Text>
        </View>

        {classification ? (
          <RiskBadge
            classification={classification}
            score={assessment.score}
            compact
          />
        ) : null}
      </View>

      <View style={styles.tail}>
        <Text style={[styles.time, { color: colors.mutedForeground }]}>
          {formatShortTimestamp(call.timestamp)}
        </Text>
        <ChevronRight size={16} color={colors.border} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.65,
  },
  body: {
    flex: 1,
    gap: 5,
  },
  name: {
    flexShrink: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  meta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    flexShrink: 1,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
  },
  tail: {
    alignItems: 'flex-end',
    gap: 6,
  },
  time: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
  },
});
