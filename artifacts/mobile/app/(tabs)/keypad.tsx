import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenHeader, WEB_BOTTOM_INSET } from '@/components/ScreenHeader';
import { getScenario, SCENARIOS } from '@/lib/scenarios';

interface Key {
  digit: string;
  letters?: string;
}

const KEYS: Key[] = [
  { digit: '1' },
  { digit: '2', letters: 'ABC' },
  { digit: '3', letters: 'DEF' },
  { digit: '4', letters: 'GHI' },
  { digit: '5', letters: 'JKL' },
  { digit: '6', letters: 'MNO' },
  { digit: '7', letters: 'PQRS' },
  { digit: '8', letters: 'TUV' },
  { digit: '9', letters: 'WXYZ' },
  { digit: '*' },
  { digit: '0', letters: '+' },
  { digit: '#' },
];

export default function KeypadScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [dialed, setDialed] = useState<string>('');
  const [scenarioId, setScenarioId] = useState<string>(SCENARIOS[0]!.id);

  const tap = (style: Haptics.ImpactFeedbackStyle) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(style);
  };

  const press = (digit: string) => {
    tap(Haptics.ImpactFeedbackStyle.Light);
    setDialed((prev) => (prev.length >= 15 ? prev : prev + digit));
  };

  const backspace = () => {
    tap(Haptics.ImpactFeedbackStyle.Light);
    setDialed((prev) => prev.slice(0, -1));
  };

  const startCall = () => {
    tap(Haptics.ImpactFeedbackStyle.Heavy);
    const scenario = getScenario(scenarioId);
    router.push({
      pathname: '/call/live',
      params: {
        scenarioId: scenario.id,
        name: dialed ? '' : scenario.callerName,
        number: dialed || scenario.callerNumber,
        direction: 'incoming',
      },
    });
  };

  const bottomPad =
    (Platform.OS === 'web' ? WEB_BOTTOM_INSET : insets.bottom) + 80;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Keypad" />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.display}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.dialedText,
              { color: dialed ? colors.foreground : colors.border },
            ]}
          >
            {dialed || 'Enter a number'}
          </Text>
          <Pressable
            onPress={backspace}
            disabled={dialed.length === 0}
            hitSlop={12}
            testID="backspace"
            style={({ pressed }) => [
              styles.backspace,
              dialed.length === 0 && styles.hidden,
              pressed && styles.pressed,
            ]}
          >
            <Feather name="delete" size={22} color={colors.mutedForeground} />
          </Pressable>
        </View>

        <View style={styles.pad}>
          {KEYS.map((key) => (
            <Pressable
              key={key.digit}
              onPress={() => press(key.digit)}
              testID={`key-${key.digit}`}
              style={({ pressed }) => [
                styles.key,
                { backgroundColor: colors.card, borderColor: colors.border },
                pressed && styles.keyPressed,
              ]}
            >
              <Text style={[styles.keyDigit, { color: colors.foreground }]}>
                {key.digit}
              </Text>
              {key.letters ? (
                <Text
                  style={[styles.keyLetters, { color: colors.mutedForeground }]}
                >
                  {key.letters}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>

        <View
          style={[
            styles.simulate,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderRadius: colors.radius,
            },
          ]}
        >
          <View style={styles.simulateHeader}>
            <View
              style={[styles.shield, { backgroundColor: colors.primarySoft }]}
            >
              <Feather name="shield" size={15} color={colors.primary} />
            </View>
            <View style={styles.simulateCopy}>
              <Text
                style={[styles.simulateTitle, { color: colors.foreground }]}
              >
                Screened call
              </Text>
              <Text
                style={[
                  styles.simulateSub,
                  { color: colors.mutedForeground },
                ]}
              >
                Pick a caller type to place a live, screened call
              </Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {SCENARIOS.map((scenario) => {
              const active = scenario.id === scenarioId;
              return (
                <Pressable
                  key={scenario.id}
                  onPress={() => {
                    tap(Haptics.ImpactFeedbackStyle.Light);
                    setScenarioId(scenario.id);
                  }}
                  testID={`scenario-${scenario.id}`}
                  style={({ pressed }) => [
                    styles.chip,
                    {
                      backgroundColor: active
                        ? colors.primary
                        : colors.elevated,
                      borderColor: active ? colors.primary : colors.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      {
                        color: active
                          ? colors.primaryForeground
                          : colors.mutedForeground,
                      },
                    ]}
                  >
                    {scenario.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={startCall}
            testID="start-call"
            style={({ pressed }) => [
              styles.callButton,
              { backgroundColor: colors.success },
              pressed && styles.callPressed,
            ]}
          >
            <Feather name="phone-call" size={19} color="#04170B" />
            <Text style={styles.callText}>Start call</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 20,
  },
  display: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
  },
  dialedText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 34,
    letterSpacing: 1,
  },
  backspace: {
    padding: 6,
  },
  hidden: {
    opacity: 0,
  },
  pad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  key: {
    width: '31.5%',
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  keyPressed: {
    opacity: 0.55,
    transform: [{ scale: 0.97 }],
  },
  keyDigit: {
    fontFamily: 'Inter_500Medium',
    fontSize: 24,
    lineHeight: 28,
  },
  keyLetters: {
    fontFamily: 'Inter_500Medium',
    fontSize: 9.5,
    letterSpacing: 2,
  },
  simulate: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 14,
  },
  simulateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  shield: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simulateCopy: {
    flex: 1,
    gap: 2,
  },
  simulateTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
  },
  simulateSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  chipRow: {
    gap: 8,
    paddingRight: 4,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
  },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 52,
    borderRadius: 999,
  },
  callPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
  callText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: '#04170B',
  },
  pressed: {
    opacity: 0.6,
  },
});
