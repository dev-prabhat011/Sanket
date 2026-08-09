import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import {
  ChevronRight,
  Delete,
  type LucideIcon,
  PhoneCall,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenHeader, WEB_BOTTOM_INSET } from '@/components/ScreenHeader';
import { ScriptSafeText } from '@/components/ScriptSafeText';
import {
  CLASSIFICATION_LABEL,
  normalizeNumber,
  REPUTATIONS,
  type CallerReputation,
} from '@/lib/callerReputation';
import { getScenario, SCENARIOS } from '@/lib/scenarios';

interface Key {
  digit: string;
  letters?: string;
}

type StatusTone = 'idle' | 'analyzing' | 'safe' | 'caution' | 'risk';

interface ScreeningStatus {
  tone: StatusTone;
  text: string;
  Icon: LucideIcon;
}

type Palette = ReturnType<typeof useColors>;

/** Match a dialled number against the reputation data by its last 10 digits. */
function findReputation(dialed: string): CallerReputation | null {
  const digits = normalizeNumber(dialed).slice(-10);
  if (digits.length < 10) return null;
  return (
    REPUTATIONS.find(
      (entry) => normalizeNumber(entry.number).slice(-10) === digits,
    ) ?? null
  );
}

/**
 * Live screening state for the number being dialled. It only ever reports what
 * the reputation data actually knows — an unrecognised number is "analyzing",
 * never "safe".
 */
function screeningStatus(dialed: string): ScreeningStatus {
  if (dialed.length === 0) {
    return {
      tone: 'idle',
      text: 'Sanket is ready to screen this call',
      Icon: Shield,
    };
  }

  const reputation = findReputation(dialed);
  if (!reputation) {
    return {
      tone: 'analyzing',
      text: 'Analyzing… caller not recognised yet',
      Icon: ShieldQuestion,
    };
  }

  const tone: StatusTone =
    reputation.classification === 'SAFE'
      ? 'safe'
      : reputation.classification === 'SUSPICIOUS'
        ? 'caution'
        : 'risk';

  return {
    tone,
    text: `${reputation.name} · ${CLASSIFICATION_LABEL[reputation.classification]} ${reputation.score}/100`,
    Icon:
      tone === 'safe'
        ? ShieldCheck
        : tone === 'caution'
          ? ShieldQuestion
          : ShieldAlert,
  };
}

function statusColor(colors: Palette, tone: StatusTone): string {
  if (tone === 'safe') return colors.success;
  if (tone === 'risk') return colors.destructive;
  if (tone === 'analyzing' || tone === 'caution') return colors.warning;
  return colors.mutedForeground;
}

function statusSoft(colors: Palette, tone: StatusTone): string {
  if (tone === 'safe') return colors.successSoft;
  if (tone === 'risk') return colors.destructiveSoft;
  if (tone === 'analyzing' || tone === 'caution') return colors.warningSoft;
  return colors.elevated;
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

  const status = useMemo(() => screeningStatus(dialed), [dialed]);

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
        <View
          style={[styles.status, { backgroundColor: statusSoft(colors, status.tone) }]}
          testID="keypad-status"
        >
          <status.Icon size={13} color={statusColor(colors, status.tone)} />
          <Text
            numberOfLines={1}
            style={[
              styles.statusText,
              { color: statusColor(colors, status.tone) },
            ]}
          >
            {status.text}
          </Text>
        </View>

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
            <Delete size={22} color={colors.mutedForeground} />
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
              <Shield size={15} color={colors.primary} />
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
            <PhoneCall size={19} color="#04170B" />
            <Text style={styles.callText}>Start call</Text>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Hindi conversation screening: the caller is an unknown number,
              so the risk score comes entirely from what is said. */}
          <Pressable
            onPress={() => {
              tap(Haptics.ImpactFeedbackStyle.Medium);
              router.push('/call/demo');
            }}
            testID="start-hindi-call"
            style={({ pressed }) => [
              styles.hindiButton,
              {
                backgroundColor: colors.elevated,
                borderColor: colors.border,
                borderRadius: colors.radius,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.hindiFlag}>🇮🇳</Text>
            <View style={styles.hindiCopy}>
              <ScriptSafeText
                style={[styles.hindiTitle, { color: colors.foreground }]}
              >
                हिन्दी कॉल स्क्रीन करें
              </ScriptSafeText>
              <Text style={[styles.hindiSub, { color: colors.mutedForeground }]}>
                Screen a Hindi call · scored from the conversation
              </Text>
            </View>
            <ChevronRight size={16} color={colors.mutedForeground} />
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
    gap: 16,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: '100%',
  },
  statusText: {
    flexShrink: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    letterSpacing: 0.2,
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
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  hindiButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hindiFlag: {
    fontSize: 20,
  },
  hindiCopy: {
    flex: 1,
    gap: 2,
  },
  hindiTitle: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '600',
  },
  hindiSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
  },
});
