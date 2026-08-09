import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import { Avatar } from '@/components/Avatar';
import type { CallRecord } from '@/lib/callStorage';
import { formatDurationLabel, formatShortTimestamp } from '@/lib/format';

interface CallRowProps {
  call: CallRecord;
  onPress: () => void;
}

export function CallRow({ call, onPress }: CallRowProps) {
  const colors = useColors();
  const display = call.name ?? call.number;
  const missed = call.direction === 'missed';

  const directionIcon: React.ComponentProps<typeof Feather>['name'] =
    call.direction === 'outgoing'
      ? 'arrow-up-right'
      : call.direction === 'missed'
        ? 'arrow-down-left'
        : 'arrow-down-left';

  const directionColor = missed ? colors.destructive : colors.mutedForeground;

  return (
    <Pressable
      onPress={onPress}
      testID={`call-row-${call.id}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.card,
          borderColor: call.flagged ? 'rgba(239,68,68,0.35)' : colors.border,
          borderRadius: colors.radius,
        },
        pressed && styles.pressed,
      ]}
    >
      <Avatar
        label={display}
        size={46}
        color={call.flagged ? '#7F1D1D' : undefined}
      />

      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.name,
              { color: missed ? colors.destructive : colors.foreground },
            ]}
          >
            {display}
          </Text>
          {call.flagged ? (
            <View
              style={[styles.badge, { backgroundColor: colors.destructiveSoft }]}
            >
              <Feather name="shield-off" size={11} color={colors.destructive} />
              <Text style={[styles.badgeText, { color: colors.destructive }]}>
                Flagged
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.metaRow}>
          <Feather name={directionIcon} size={13} color={directionColor} />
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            {call.direction === 'missed'
              ? 'Missed'
              : formatDurationLabel(call.durationSec)}
          </Text>
          {call.name ? (
            <>
              <View style={[styles.dot, { backgroundColor: colors.border }]} />
              <Text
                numberOfLines={1}
                style={[styles.meta, { color: colors.mutedForeground }]}
              >
                {call.number}
              </Text>
            </>
          ) : null}
        </View>
      </View>

      <View style={styles.tail}>
        <Text style={[styles.time, { color: colors.mutedForeground }]}>
          {formatShortTimestamp(call.timestamp)}
        </Text>
        <Feather name="chevron-right" size={16} color={colors.border} />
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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flexShrink: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    letterSpacing: 0.3,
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
