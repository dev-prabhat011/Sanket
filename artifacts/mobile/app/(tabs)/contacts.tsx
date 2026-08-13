import React from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Phone } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { RiskBadge } from '@/components/RiskBadge';
import { ScreenHeader, WEB_BOTTOM_INSET } from '@/components/ScreenHeader';
import { lookupReputation } from '@/lib/callerReputation';
import { CONTACTS, type Contact } from '@/lib/contacts';
import { NORMAL_SCENARIO_ID } from '@/lib/scenarios';

/**
 * Inline trust label for a saved contact.
 *
 * A saved number is trusted by default; when Sanket also has reputation
 * data for it, that verdict and its score win.
 */
function trustFor(contact: Contact) {
  const reputation = lookupReputation(contact.number);
  if (!reputation) {
    return { classification: 'SAFE' as const, label: 'Trusted', score: null };
  }
  return {
    classification: reputation.classification,
    label:
      reputation.classification === 'SAFE'
        ? 'Trusted'
        : reputation.classification === 'SUSPICIOUS'
          ? 'Suspicious'
          : 'High risk',
    score: reputation.score,
  };
}

const FlatListAny: any = FlatList;

export default function ContactsScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const bottomPad =
    (Platform.OS === 'web' ? WEB_BOTTOM_INSET : insets.bottom) + 70;

  // Calling a saved contact runs the "Normal Call" script — proof that the
  // engine does not false-positive on legitimate conversations.
  const callContact = (contact: Contact) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    router.push({
      pathname: '/call/live',
      params: {
        scenarioId: NORMAL_SCENARIO_ID,
        name: contact.name,
        number: contact.number,
        direction: 'outgoing',
      },
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Contacts" subtitle={`${CONTACTS.length} people`} />

      <FlatListAny
        data={CONTACTS}
        keyExtractor={(item: any) => item.id}
        contentContainerStyle={StyleSheet.flatten([styles.list, { paddingBottom: bottomPad }]) as any}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }: { item: typeof CONTACTS[number] }) => {
          const trust = trustFor(item);
          return (
          <View
            style={[
              styles.row,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderRadius: colors.radius,
              },
            ]}
          >
            <Avatar label={item.name} size={44} />
            <View style={styles.body}>
              <Text style={[styles.name, { color: colors.foreground }]}>
                {item.name}
              </Text>
              <View style={styles.metaRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.number, { color: colors.mutedForeground }]}
                >
                  {item.number}
                </Text>
                <RiskBadge
                  classification={trust.classification}
                  score={trust.score}
                  label={trust.label}
                  compact
                />
              </View>
            </View>

            <Pressable
              onPress={() => callContact(item)}
              testID={`call-contact-${item.id}`}
              hitSlop={8}
              style={({ pressed }) => [
                styles.callButton,
                { backgroundColor: colors.successSoft },
                pressed && styles.pressed,
              ]}
            >
              <Phone size={17} color={colors.success} />
            </Pressable>
          </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  separator: {
    height: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: {
    flex: 1,
    gap: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
  },
  number: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  callButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
    transform: [{ scale: 0.94 }],
  },
});
