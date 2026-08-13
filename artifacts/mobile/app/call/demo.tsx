import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Languages, PhoneOff, Radio } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { RiskScoreCard } from '@/components/RiskScoreCard';
import { ScriptSafeText } from '@/components/ScriptSafeText';
import { WEB_BOTTOM_INSET, WEB_TOP_INSET } from '@/components/ScreenHeader';
import { useCallHistory } from '@/context/CallHistoryContext';
import { assessCall, type RiskClassification } from '@/lib/callerReputation';
import {
  createId,
  isFraudScore,
  type CallRecord,
  type TranscriptLine,
} from '@/lib/callStorage';
import {
  analyzeConversation,
  logThreatTelemetry,
  toDetectedFlags,
} from '@/lib/conversationAnalysis';
import { formatDuration } from '@/lib/format';
import {
  HINDI_DEMO_ACTIONS,
  HINDI_DEMO_CALLER,
  HINDI_DEMO_FIRST_DELAY_MS,
  HINDI_DEMO_FRAUD_TYPE,
  HINDI_DEMO_LINE_INTERVAL_MS,
  HINDI_DEMO_LINES,
  HINDI_DEMO_TRANSLATIONS,
  HINDI_DEMO_WARNING,
} from '@/lib/hindiDemo';
import {
  LocalDemoTranscriptProvider,
  type TranscriptEvent,
  type TranscriptProvider,
} from '@/lib/transcriptProvider';
import {
  SCENARIOS,
  getScenario,
  CBI_DIGITAL_ARREST_SCENARIO_ID,
  type Scenario,
} from '@/lib/scenarios';

/**
 * The Hindi conversation-intelligence call.
 *
 * This screen exists to show one thing: the risk score is driven by what the
 * caller *says*, in the user's own language. The caller is an unknown number,
 * so nothing is known up front and every point on the meter has to be earned
 * by the conversation.
 *
 * Hindi strings are rendered through `ScriptSafeText`, never plain `Text` —
 * the Inter faces the rest of the app uses have no Devanagari glyphs.
 */
export default function HindiDemoCallScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { addCall } = useCallHistory();

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(CBI_DIGITAL_ARREST_SCENARIO_ID);
  const currentScenario = useMemo(() => getScenario(selectedScenarioId), [selectedScenarioId]);

  const [events, setEvents] = useState<TranscriptEvent[]>([]);
  const [elapsed, setElapsed] = useState<number>(0);
  const [ended, setEnded] = useState<boolean>(false);
  const [translated, setTranslated] = useState<boolean>(false);

  const scrollRef = useRef<ScrollView | null>(null);
  const signalCount = useRef<number>(0);
  const providerRef = useRef<TranscriptProvider | null>(null);
  const endingRef = useRef<boolean>(false);

  /* ------------------------------------------------------------- timer */
  useEffect(() => {
    if (ended) return;
    const id = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [ended]);

  /* ------------------------------------------------ transcript streaming */
  useEffect(() => {
    setEvents([]);
    signalCount.current = 0;
    
    if (providerRef.current) {
      providerRef.current.stop();
    }

    const provider = new LocalDemoTranscriptProvider({
      lines: currentScenario.lines,
      language: currentScenario.language,
      speaker: 'caller',
      firstDelayMs: HINDI_DEMO_FIRST_DELAY_MS,
      intervalMs: HINDI_DEMO_LINE_INTERVAL_MS,
    });

    providerRef.current = provider;
    provider.start((event) => setEvents((prev) => [...prev, event]));

    return () => {
      provider.stop();
      providerRef.current = null;
    };
  }, [selectedScenarioId, currentScenario]);

  /* ------------------------------------------------------------ analysis */
  // Recomputed from scratch on every new line: pure, cumulative, deterministic.
  const analysis = useMemo(() => analyzeConversation(events), [events]);
  const flags = useMemo(
    () => toDetectedFlags(analysis.signals),
    [analysis.signals],
  );

  // The conversation engine produces evidence; `assessCall` produces the
  // verdict. Every screen in the app goes through this same reconciliation, so
  // the number here can never disagree with the call detail screen — even
  // though this caller currently has no reputation entry to reconcile against.
  const assessment = useMemo(
    () =>
      assessCall({
        number: currentScenario.callerNumber,
        name: currentScenario.callerName,
        analyzed: events.length > 0,
        transcriptScore: analysis.riskScore,
        transcriptFlags: flags,
      }),
    [analysis.riskScore, currentScenario.callerName, currentScenario.callerNumber, events.length, flags],
  );

  // Buzz once per newly detected signal, not on every re-render.
  useEffect(() => {
    if (analysis.signals.length > signalCount.current) {
      signalCount.current = analysis.signals.length;
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
    }
  }, [analysis.signals.length]);

  const isFraud = assessment.classification === 'LIKELY_FRAUD';

  /* ------------------------------------------------------------ end call */
  const endCall = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;

    providerRef.current?.stop();
    setEnded(true);

    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }

    const transcript: TranscriptLine[] = events.map((event, index) => ({
      text: event.text,
      flagged: analysis.flaggedLines[index] ?? false,
    }));

    const score = assessment.score ?? 0;
    const record: CallRecord = {
      id: createId(),
      name: currentScenario.callerName,
      number: currentScenario.callerNumber,
      direction: 'incoming',
      timestamp: Date.now(),
      durationSec: elapsed,
      analyzed: events.length > 0,
      riskScore: score,
      flagged: isFraudScore(score),
      flags,
      transcript,
    };

    await addCall(record);

    // Persist end-of-call threat telemetry to Supabase/Drizzle backend
    logThreatTelemetry({
      callId: record.id,
      threatLevel: score >= 65 ? 'HIGH_RISK' : score >= 25 ? 'SUSPICIOUS' : 'SAFE',
      tacticDetected: flags.map(f => f.label).join(', ') || 'NONE',
      confidenceScore: Math.min(1.0, (score / 100) + 0.1),
      languageCode: events[0]?.language || 'hi-IN',
    }).catch((e) => console.warn('Telemetry error:', e));

    router.replace(`/call/${record.id}`);
  }, [
    addCall,
    analysis.flaggedLines,
    assessment.score,
    elapsed,
    events,
    flags,
    router,
  ]);

  const topInset = Platform.OS === 'web' ? WEB_TOP_INSET : insets.top;
  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 12);

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: topInset + 10 },
      ]}
    >
      {/* ------------------------------------------- Scenario Selector */}
      <View style={styles.scenarioSelectorWrap}>
        <Text style={[styles.scenarioSelectorTitle, { color: colors.mutedForeground }]}>
          DEMO SCENARIO SIMULATION
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scenarioChipsScroll}
        >
          {SCENARIOS.map((scenario) => {
            const isSelected = scenario.id === selectedScenarioId;
            return (
              <Pressable
                key={scenario.id}
                onPress={() => setSelectedScenarioId(scenario.id)}
                style={[
                  styles.scenarioChip,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.elevated,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.scenarioChipText,
                    { color: isSelected ? '#FFFFFF' : colors.foreground },
                  ]}
                >
                  {scenario.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        ref={scrollRef}
        onContentSizeChange={() =>
          scrollRef.current?.scrollToEnd({ animated: true })
        }
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* ---------------------------------------------------- caller */}
        <View style={styles.callerBlock}>
          <View
            style={[
              styles.avatarRing,
              {
                borderColor: isFraud
                  ? 'rgba(239,68,68,0.35)'
                  : 'rgba(59,130,246,0.28)',
              },
            ]}
          >
            <Avatar
              label={currentScenario.callerName}
              size={64}
              color={isFraud ? '#7F1D1D' : undefined}
            />
          </View>

          <Text
            numberOfLines={1}
            style={[styles.callerName, { color: colors.foreground }]}
          >
            {currentScenario.callerName}
          </Text>
          <Text style={[styles.callerMeta, { color: colors.mutedForeground }]}>
            {currentScenario.callerNumber} · Incoming Call
          </Text>
          <Text style={[styles.timer, { color: colors.foreground }]}>
            {formatDuration(elapsed)}
          </Text>
        </View>

        {/* -------------------------------------------- language detected */}
        <View
          style={[
            styles.languageChip,
            { backgroundColor: colors.elevated, borderColor: colors.border },
          ]}
          testID="language-detected"
        >
          <Languages size={14} color={colors.primary} />
          <Text style={styles.flag}>
            {currentScenario.language === 'hi' ? '🇮🇳' : currentScenario.language === 'ta' ? '🇮🇳' : '🇬🇧'}
          </Text>
          <ScriptSafeText
            style={[styles.languageValue, { color: colors.foreground }]}
          >
            {currentScenario.language === 'hi' ? 'हिन्दी' : currentScenario.language === 'ta' ? 'தமிழ்' : 'English'}
          </ScriptSafeText>
          <Text
            style={[styles.languageCaption, { color: colors.mutedForeground }]}
          >
            detected automatically
          </Text>
        </View>

        {/* ------------------------------------------------- risk score */}
        <RiskScoreCard
          score={assessment.score}
          classification={assessment.classification}
          caption={captionFor(assessment.classification)}
          size="large"
        />

        {/* -------------------------------------------------- transcript */}
        <View
          style={[
            styles.panel,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderRadius: colors.radius,
            },
          ]}
        >
          <View style={styles.panelHeader}>
            <View style={styles.panelTitleRow}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: ended ? colors.mutedForeground : colors.success },
                ]}
              />
              <Text
                style={[styles.panelTitle, { color: colors.mutedForeground }]}
              >
                LIVE TRANSCRIPT
              </Text>
            </View>

            <Pressable
              onPress={() => setTranslated((prev) => !prev)}
              testID="translate-toggle"
              hitSlop={8}
              style={({ pressed }) => [
                styles.translate,
                { borderColor: colors.border },
                pressed && styles.pressed,
              ]}
            >
              <ScriptSafeText
                style={[styles.translateText, { color: colors.mutedForeground }]}
              >
                {translated ? 'हिन्दी' : 'Translate'}
              </ScriptSafeText>
            </Pressable>
          </View>

          <View style={styles.transcriptBody}>
            {events.length === 0 ? (
              <Text style={[styles.listening, { color: colors.mutedForeground }]}>
                Listening…
              </Text>
            ) : (
              events.map((event, index) => {
                const flagged = analysis.flaggedLines[index] ?? false;
                return (
                  <View
                    key={`${index}-${event.timestamp}`}
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: flagged
                          ? colors.destructiveSoft
                          : colors.elevated,
                        borderColor: flagged
                          ? 'rgba(239,68,68,0.4)'
                          : 'transparent',
                      },
                    ]}
                  >
                    <ScriptSafeText
                      style={[styles.bubbleText, { color: colors.foreground }]}
                    >
                      {event.text}
                    </ScriptSafeText>
                    {translated ? (
                      <Text
                        style={[
                          styles.bubbleTranslation,
                          { color: colors.mutedForeground },
                        ]}
                      >
                        {HINDI_DEMO_TRANSLATIONS[index] ?? ''}
                      </Text>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        </View>

        {/* ----------------------------------------------------- signals */}
        {analysis.signals.length > 0 ? (
          <View
            style={[
              styles.panel,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderRadius: colors.radius,
              },
            ]}
            testID="conversation-signals"
          >
            <View style={styles.panelHeader}>
              <ScriptSafeText
                style={[styles.panelTitleHi, { color: colors.foreground }]}
              >
                {HINDI_DEMO_WARNING.signalsTitle}
              </ScriptSafeText>
              <Text
                style={[styles.panelTitle, { color: colors.mutedForeground }]}
              >
                RISK SIGNALS
              </Text>
            </View>

            <View style={styles.signalList}>
              {analysis.signals.map((signal) => {
                const tone =
                  signal.tone === 'critical'
                    ? colors.destructive
                    : colors.warning;
                return (
                  <View key={signal.id} style={styles.signalRow}>
                    <View
                      style={[styles.signalPip, { backgroundColor: tone }]}
                    />
                    <View style={styles.signalCopy}>
                      <ScriptSafeText
                        style={[styles.signalHi, { color: colors.foreground }]}
                      >
                        {signal.hi}
                      </ScriptSafeText>
                      <Text
                        style={[
                          styles.signalEn,
                          { color: colors.mutedForeground },
                        ]}
                      >
                        {signal.en}
                      </Text>
                    </View>
                    <Text
                      style={[styles.signalWeight, { color: tone }]}
                    >
                      +{signal.weight}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* ----------------------------------------------- Hindi warning */}
        {isFraud ? (
          <View
            style={[
              styles.warning,
              {
                backgroundColor: colors.destructiveSoft,
                borderColor: 'rgba(239,68,68,0.45)',
                borderRadius: colors.radius,
              },
            ]}
            testID="hindi-warning"
          >
            <View style={styles.warningHead}>
              <Radio size={16} color={colors.destructive} />
              <ScriptSafeText
                style={[styles.warningTitle, { color: colors.destructive }]}
              >
                {HINDI_DEMO_WARNING.title}
              </ScriptSafeText>
            </View>

            <ScriptSafeText
              style={[styles.warningBody, { color: colors.foreground }]}
            >
              {HINDI_DEMO_WARNING.body}
            </ScriptSafeText>

            <View
              style={[styles.fraudType, { borderColor: 'rgba(239,68,68,0.3)' }]}
            >
              <Text style={styles.flag}>{HINDI_DEMO_FRAUD_TYPE.icon}</Text>
              <View style={styles.fraudTypeCopy}>
                <Text
                  style={[styles.fraudTypeLabel, { color: colors.foreground }]}
                >
                  {HINDI_DEMO_FRAUD_TYPE.label}
                </Text>
                <Text
                  style={[
                    styles.fraudTypeIntent,
                    { color: colors.mutedForeground },
                  ]}
                >
                  {HINDI_DEMO_FRAUD_TYPE.intent}
                </Text>
              </View>
            </View>

            <View style={styles.advice}>
              <ScriptSafeText
                style={[styles.adviceTitle, { color: colors.foreground }]}
              >
                {HINDI_DEMO_WARNING.actionTitle}
              </ScriptSafeText>
              <ScriptSafeText
                style={[styles.adviceBody, { color: colors.foreground }]}
              >
                {HINDI_DEMO_WARNING.actionBody}
              </ScriptSafeText>
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* ------------------------------------------------------- controls */}
      <View
        style={[
          styles.controls,
          {
            paddingBottom: bottomInset + 8,
            borderTopColor: colors.border,
            backgroundColor: colors.background,
          },
        ]}
      >
        <Pressable
          onPress={endCall}
          testID="end-call"
          style={({ pressed }) => [
            styles.endButton,
            { backgroundColor: colors.destructive },
            pressed && styles.pressed,
          ]}
        >
          <PhoneOff size={20} color="#FFFFFF" />
          <ScriptSafeText style={styles.endLabel}>
            {HINDI_DEMO_ACTIONS.end}
          </ScriptSafeText>
        </Pressable>
      </View>
    </View>
  );
}

/** English caption inside the shared risk card — Inter has no Devanagari. */
function captionFor(classification: RiskClassification | null): string {
  if (classification === null) return 'Listening to the call…';
  if (classification === 'LIKELY_FRAUD') {
    return 'Multiple fraud signals detected in this conversation';
  }
  if (classification === 'SUSPICIOUS') {
    return 'Warning signs in what this caller is saying';
  }
  return 'Analyzing the conversation…';
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 12,
  },
  callerBlock: {
    alignItems: 'center',
    gap: 4,
  },
  avatarRing: {
    padding: 5,
    borderRadius: 999,
    borderWidth: 2,
    marginBottom: 6,
  },
  callerName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 21,
    letterSpacing: -0.3,
  },
  callerMeta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
  },
  timer: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  languageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  flag: {
    fontSize: 14,
  },
  languageValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  languageCaption: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
  },
  panel: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  panelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  panelTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 1.3,
  },
  panelTitleHi: {
    fontSize: 15,
    fontWeight: '600',
  },
  translate: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  translateText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
  },
  transcriptBody: {
    gap: 8,
  },
  listening: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    fontStyle: 'italic',
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
    maxWidth: '97%',
    gap: 5,
  },
  // Devanagari needs more line height than Latin at the same point size.
  bubbleText: {
    fontSize: 17,
    lineHeight: 28,
  },
  bubbleTranslation: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  signalList: {
    gap: 10,
  },
  signalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  signalPip: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  signalCopy: {
    flex: 1,
    gap: 1,
  },
  signalHi: {
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '500',
  },
  signalEn: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
  },
  signalWeight: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  warning: {
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  warningHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  warningTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  warningBody: {
    fontSize: 16,
    lineHeight: 27,
  },
  fraudType: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  fraudTypeCopy: {
    flex: 1,
    gap: 1,
  },
  fraudTypeLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
  },
  fraudTypeIntent: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11.5,
  },
  advice: {
    gap: 4,
  },
  adviceTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  adviceBody: {
    fontSize: 15,
    lineHeight: 26,
  },
  controls: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  endButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: 999,
  },
  endLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.985 }],
  },
  scenarioSelectorWrap: {
    paddingVertical: 8,
    gap: 6,
  },
  scenarioSelectorTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
    paddingHorizontal: 20,
  },
  scenarioChipsScroll: {
    paddingHorizontal: 20,
    gap: 8,
  },
  scenarioChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  scenarioChipText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
});
