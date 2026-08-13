import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { PhoneOff, RotateCcw } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CallRow } from '@/components/CallRow';
import {
  ProtectionSummary,
  type ProtectionStats,
} from '@/components/ProtectionSummary';
import { ScreenHeader, WEB_BOTTOM_INSET } from '@/components/ScreenHeader';
import { useCallHistory } from '@/context/CallHistoryContext';
import { assessCall } from '@/lib/callerReputation';
import { type CallRecord } from '@/lib/callStorage';

const FlatListAny: any = FlatList;

export default function RecentsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { calls, loading, resetHistory } = useCallHistory();

  // Counted from the real call log, using the same assessment the caller
  // report uses — the summary can never disagree with the rows beneath it.
  const stats = useMemo<ProtectionStats>(() => {
    let analyzed = 0;
    let threats = 0;
    let cleared = 0;

    for (const call of calls) {
      const assessment = assessCall({
        number: call.number,
        name: call.name,
        analyzed: call.analyzed,
        transcriptScore: call.riskScore,
        transcriptFlags: call.flags,
      });
      if (!assessment.scored) continue;
      analyzed += 1;
      if (assessment.classification === 'LIKELY_FRAUD') threats += 1;
      else if (assessment.classification === 'SAFE') cleared += 1;
    }

    return { analyzed, threats, cleared };
  }, [calls]);

  const bottomPad =
    (Platform.OS === 'web' ? WEB_BOTTOM_INSET : insets.bottom) + 70;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Recents"
        subtitle="Screened on-device, nothing leaves your phone"
        right={
          <Pressable
            onPress={() => {
              if (Platform.OS !== 'web') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }
              resetHistory();
            }}
            hitSlop={10}
            testID="reset-history"
            style={({ pressed }) => [
              styles.headerButton,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
              },
              pressed && styles.pressed,
            ]}
          >
            <RotateCcw size={16} color={colors.mutedForeground} />
          </Pressable>
        }
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatListAny
          data={calls}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={StyleSheet.flatten([
            styles.list,
            { paddingBottom: bottomPad },
            calls.length === 0 && styles.listEmpty,
          ]) as any}
          scrollEnabled={calls.length > 0}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            calls.length > 0 ? (
              <View style={styles.summaryWrap}>
                <ProtectionSummary stats={stats} />
              </View>
            ) : null
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }: { item: CallRecord }) => (
            <CallRow
              call={item}
              onPress={() => router.push(`/call/${item.id}`)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.center}>
              <PhoneOff size={28} color={colors.border} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
                No calls yet
              </Text>
              <Text
                style={[styles.emptyBody, { color: colors.mutedForeground }]}
              >
                Start a call from the Keypad or Contacts tab and it will appear
                here.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.6,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  listEmpty: {
    flexGrow: 1,
  },
  summaryWrap: {
    paddingBottom: 14,
  },
  separator: {
    height: 10,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
  },
  emptyBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
});
