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
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CallRow } from '@/components/CallRow';
import { ScreenHeader, WEB_BOTTOM_INSET } from '@/components/ScreenHeader';
import { useCallHistory } from '@/context/CallHistoryContext';

export default function RecentsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { calls, loading, resetHistory } = useCallHistory();

  const flaggedCount = useMemo(
    () => calls.filter((call) => call.flagged).length,
    [calls],
  );

  const bottomPad =
    (Platform.OS === 'web' ? WEB_BOTTOM_INSET : insets.bottom) + 70;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Recents"
        subtitle={
          flaggedCount > 0
            ? `${flaggedCount} call${flaggedCount > 1 ? 's' : ''} flagged as fraud`
            : 'Screened on-device, nothing leaves your phone'
        }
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
            <Feather
              name="rotate-ccw"
              size={16}
              color={colors.mutedForeground}
            />
          </Pressable>
        }
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={calls}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: bottomPad },
            calls.length === 0 && styles.listEmpty,
          ]}
          scrollEnabled={calls.length > 0}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => (
            <CallRow
              call={item}
              onPress={() => router.push(`/call/${item.id}`)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.center}>
              <Feather name="phone-off" size={28} color={colors.border} />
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
