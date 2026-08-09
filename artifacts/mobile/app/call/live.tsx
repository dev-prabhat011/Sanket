import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  PhoneOff,
  Volume1,
  Volume2,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { FlagBanner } from '@/components/FlagBanner';
import { RiskScoreCard } from '@/components/RiskScoreCard';
import { WEB_BOTTOM_INSET, WEB_TOP_INSET } from '@/components/ScreenHeader';
import { useCallHistory } from '@/context/CallHistoryContext';
import {
  createId,
  isFraudScore,
  type CallDirection,
  type CallRecord,
  type TranscriptLine,
} from '@/lib/callStorage';
import {
  assessCall,
  lookupReputation,
  type RiskAssessment,
} from '@/lib/callerReputation';
import {
  detectRedFlags,
  scoreFromCategories,
  type DetectedFlag,
  type FlagCategory,
} from '@/lib/detectionEngine';
import { formatDuration } from '@/lib/format';
import {
  getScenario,
  getScenarioForNumber,
  LINE_INTERVAL_MS,
  NORMAL_SCENARIO_ID,
} from '@/lib/scenarios';

/** A flag banner stays on screen for at least this long before being replaced. */
const BANNER_MIN_MS = 4000;
const BANNER_MAX_MS = 6500;

export default function LiveCallScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { addCall } = useCallHistory();

  const params = useLocalSearchParams<{
    scenarioId?: string;
    name?: string;
    number?: string;
    direction?: string;
  }>();

  const callerName = params.name && params.name.length > 0 ? params.name : null;
  const requestedNumber = params.number || null;

  // Score reconciliation: a caller with a known reputation never scores lower
  // than that reputation, no matter how innocent the transcript sounds.
  const reputation = lookupReputation(requestedNumber);

  /**
   * Pick the conversation. An explicit scenario always wins; otherwise the
   * script is chosen from the number so a caller never says something that
   * contradicts their reputation (a safe caller cannot read a scam script).
   */
  const scenario = params.scenarioId
    ? getScenario(params.scenarioId)
    : (getScenarioForNumber(requestedNumber) ??
      getScenario(
        reputation?.classification === 'SAFE' ? NORMAL_SCENARIO_ID : undefined,
      ));

  const callerNumber = requestedNumber ?? scenario.callerNumber;
  const direction: CallDirection =
    params.direction === 'outgoing' ? 'outgoing' : 'incoming';
  const displayName = callerName ?? reputation?.name ?? callerNumber;

  const [elapsed, setElapsed] = useState<number>(0);
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [flags, setFlags] = useState<DetectedFlag[]>([]);
  const [riskScore, setRiskScore] = useState<number>(0);
  const [banner, setBanner] = useState<DetectedFlag | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [speaker, setSpeaker] = useState<boolean>(false);
  const [ended, setEnded] = useState<boolean>(false);
  const [whyOpen, setWhyOpen] = useState<boolean>(false);

  const scrollRef = useRef<ScrollView | null>(null);
  const categoriesRef = useRef<Set<FlagCategory>>(new Set());
  const bannerQueue = useRef<DetectedFlag[]>([]);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerShownAt = useRef<number>(0);

  /* ---------------------------------------------------------------- timer */
  useEffect(() => {
    if (ended) return;
    const id = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [ended]);

  /* --------------------------------------------------------- banner queue */
  const showNextBanner = useCallback(() => {
    const next = bannerQueue.current.shift();
    if (!next) {
      setBanner(null);
      return;
    }
    setBanner(next);
    bannerShownAt.current = Date.now();
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(showNextBanner, BANNER_MAX_MS);
  }, []);

  const enqueueBanner = useCallback(
    (flag: DetectedFlag) => {
      bannerQueue.current.push(flag);
      if (!bannerTimer.current) showNextBanner();
    },
    [showNextBanner],
  );

  const dismissBanner = useCallback(() => {
    // Honour the minimum on-screen time even if the user taps immediately.
    const shownFor = Date.now() - bannerShownAt.current;
    if (shownFor < BANNER_MIN_MS) return;
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = null;
    showNextBanner();
  }, [showNextBanner]);

  /* ------------------------------------------------- transcript streaming */
  useEffect(() => {
    if (ended) return;

    let index = 0;
    const spoken: string[] = [];

    const emit = () => {
      const text = scenario.lines[index];
      if (text === undefined) return;

      // Run the detection engine against this line, giving it the earlier
      // lines so cross-line rules (impersonation) can fire correctly.
      const detected = detectRedFlags(text, [...spoken]);
      spoken.push(text);
      index += 1;

      setLines((prev) => [...prev, { text, flagged: detected.length > 0 }]);

      const fresh = detected.filter(
        (flag) => !categoriesRef.current.has(flag.category),
      );
      if (fresh.length > 0) {
        fresh.forEach((flag) => categoriesRef.current.add(flag.category));
        setFlags((prev) => [...prev, ...fresh]);
        setRiskScore(
          scoreFromCategories(Array.from(categoriesRef.current)),
        );
        fresh.forEach(enqueueBanner);
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }
      }
    };

    // First line lands shortly after the call connects, then one every 2.5s.
    const first = setTimeout(emit, 1200);
    const interval = setInterval(() => {
      if (index >= scenario.lines.length) {
        clearInterval(interval);
        return;
      }
      emit();
    }, LINE_INTERVAL_MS);

    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [scenario, ended, enqueueBanner]);

  useEffect(
    () => () => {
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
    },
    [],
  );

  /* ---------------------------------------------------------- assessment */
  // The live verdict comes from the same reconciliation the caller report
  // uses, so the score on this screen is the score the user sees afterwards.
  const assessment = useMemo(
    () =>
      assessCall({
        number: callerNumber,
        name: callerName,
        analyzed: true,
        transcriptScore: riskScore,
        transcriptFlags: flags,
      }),
    [callerNumber, callerName, riskScore, flags],
  );

  /* ------------------------------------------------------------- end call */
  const endCall = useCallback(async () => {
    if (ended) return;
    setEnded(true);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }

    // Persist the reconciled score so Recents and the caller report agree.
    const finalScore = assessment.score ?? riskScore;

    const record: CallRecord = {
      id: createId(),
      name: callerName,
      number: callerNumber,
      direction,
      timestamp: Date.now(),
      durationSec: elapsed,
      analyzed: true,
      riskScore: finalScore,
      flagged: isFraudScore(finalScore),
      flags,
      transcript: lines,
    };

    await addCall(record);
    router.replace(`/call/${record.id}`);
  }, [
    addCall,
    assessment,
    callerName,
    callerNumber,
    direction,
    elapsed,
    ended,
    flags,
    lines,
    riskScore,
    router,
  ]);

  const topInset = Platform.OS === 'web' ? WEB_TOP_INSET : insets.top;
  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 12);

  const displayScore = assessment.score ?? 0;
  const classification = assessment.classification;
  const danger = classification === 'LIKELY_FRAUD';
  const risky = danger || classification === 'SUSPICIOUS';
  const reason = riskReason(assessment);
  const evidence = assessment.signals.slice(0, 3);

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: topInset + 12 },
      ]}
    >
      {/* ------------------------------------------------------ caller card */}
      <View style={styles.callerBlock}>
        <View
          style={[
            styles.avatarRing,
            {
              borderColor: danger
                ? 'rgba(239,68,68,0.35)'
                : 'rgba(59,130,246,0.28)',
            },
          ]}
        >
          <Avatar
            label={displayName}
            size={risky ? 72 : 92}
            color={danger ? '#7F1D1D' : undefined}
          />
        </View>

        <Text
          numberOfLines={1}
          style={[styles.callerName, { color: colors.foreground }]}
        >
          {displayName}
        </Text>
        <Text style={[styles.callerMeta, { color: colors.mutedForeground }]}>
          {callerName ? `${callerNumber} · ` : ''}
          {direction === 'outgoing' ? 'Outgoing' : 'Incoming'}
        </Text>
        <Text style={[styles.timer, { color: colors.foreground }]}>
          {formatDuration(elapsed)}
        </Text>
      </View>

      {/* --------------------------------------------------- CallShield block */}
      <View style={styles.meterWrap}>
        <RiskScoreCard
          score={displayScore}
          classification={classification}
          caption={reason}
          size={risky ? 'large' : 'compact'}
        />

        {evidence.length > 0 ? (
          <View style={styles.whyBlock}>
            <Pressable
              onPress={() => setWhyOpen((prev) => !prev)}
              testID="why-toggle"
              hitSlop={8}
              style={({ pressed }) => [
                styles.whyToggle,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.whyText, { color: colors.foreground }]}>
                {whyOpen ? 'Hide evidence' : 'Why?'}
              </Text>
              {whyOpen ? (
                <ChevronUp size={14} color={colors.mutedForeground} />
              ) : (
                <ChevronDown size={14} color={colors.mutedForeground} />
              )}
            </Pressable>

            {whyOpen ? (
              <View
                style={[
                  styles.evidence,
                  {
                    backgroundColor: colors.elevated,
                    borderColor: colors.border,
                    borderRadius: colors.radius,
                  },
                ]}
                testID="why-evidence"
              >
                {evidence.map((signal) => (
                  <View key={signal.id} style={styles.evidenceRow}>
                    <View
                      style={[
                        styles.evidencePip,
                        {
                          backgroundColor:
                            signal.tone === 'critical'
                              ? colors.destructive
                              : signal.tone === 'caution'
                                ? colors.warning
                                : colors.success,
                        },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.evidenceLabel,
                        { color: colors.foreground },
                      ]}
                    >
                      {signal.label}
                    </Text>
                    {signal.weight !== null ? (
                      <Text
                        style={[
                          styles.evidenceWeight,
                          { color: colors.mutedForeground },
                        ]}
                      >
                        +{signal.weight}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* ------------------------------------------------------- flag banner */}
      {banner ? (
        <View style={styles.bannerWrap}>
          <FlagBanner flag={banner} onDismiss={dismissBanner} />
        </View>
      ) : null}

      {/* --------------------------------------------------------- transcript */}
      <View
        style={[
          styles.transcript,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderRadius: colors.radius,
          },
        ]}
      >
        <View style={styles.transcriptHeader}>
          <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
          <Text
            style={[styles.transcriptTitle, { color: colors.mutedForeground }]}
          >
            LIVE TRANSCRIPT
          </Text>
        </View>

        <ScrollView
          ref={scrollRef}
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: true })
          }
          contentContainerStyle={styles.transcriptBody}
          showsVerticalScrollIndicator={false}
        >
          {lines.length === 0 ? (
            <Text
              style={[styles.listening, { color: colors.mutedForeground }]}
            >
              Listening…
            </Text>
          ) : (
            lines.map((line, index) => (
              <View
                key={`${index}-${line.text.slice(0, 12)}`}
                style={[
                  styles.bubble,
                  {
                    backgroundColor: line.flagged
                      ? colors.destructiveSoft
                      : colors.elevated,
                    borderColor: line.flagged
                      ? 'rgba(239,68,68,0.4)'
                      : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[styles.bubbleText, { color: colors.foreground }]}
                >
                  {line.text}
                </Text>
              </View>
            ))
          )}
        </ScrollView>
      </View>

      {/* ------------------------------------------------------ call controls */}
      <View style={[styles.controls, { paddingBottom: bottomInset + 8 }]}>
        <Pressable
          onPress={() => setMuted((prev) => !prev)}
          testID="mute"
          style={({ pressed }) => [
            styles.controlButton,
            {
              backgroundColor: muted ? colors.foreground : colors.elevated,
            },
            pressed && styles.pressed,
          ]}
        >
          {muted ? (
            <MicOff size={20} color={colors.background} />
          ) : (
            <Mic size={20} color={colors.foreground} />
          )}
        </Pressable>

        <Pressable
          onPress={endCall}
          testID="end-call"
          style={({ pressed }) => [
            styles.endButton,
            { backgroundColor: colors.destructive },
            pressed && styles.pressed,
          ]}
        >
          <PhoneOff size={24} color="#FFFFFF" />
        </Pressable>

        <Pressable
          onPress={() => setSpeaker((prev) => !prev)}
          testID="speaker"
          style={({ pressed }) => [
            styles.controlButton,
            {
              backgroundColor: speaker ? colors.foreground : colors.elevated,
            },
            pressed && styles.pressed,
          ]}
        >
          {speaker ? (
            <Volume2 size={20} color={colors.background} />
          ) : (
            <Volume1 size={20} color={colors.foreground} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

/**
 * One-line reason shown inside the risk card, assembled from the evidence the
 * assessment already carries — never free text about signals it does not have.
 */
function riskReason(assessment: RiskAssessment): string {
  const { classification, signals } = assessment;

  if (classification === 'LIKELY_FRAUD') {
    const critical = signals.filter((signal) => signal.tone === 'critical');
    if (critical.length > 1) return 'Multiple fraud signals detected';
    return critical[0]?.label ?? 'Fraud signals detected on this call';
  }

  if (classification === 'SUSPICIOUS') {
    const weighted = signals.find((signal) => signal.weight !== null);
    return weighted?.label ?? 'Warning signs on this caller';
  }

  return 'No warning signs on this caller';
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 20,
  },
  callerBlock: {
    alignItems: 'center',
    gap: 6,
  },
  avatarRing: {
    padding: 6,
    borderRadius: 999,
    borderWidth: 2,
    marginBottom: 10,
  },
  callerName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 24,
    letterSpacing: -0.4,
  },
  callerMeta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  timer: {
    fontFamily: 'Inter_500Medium',
    fontSize: 17,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  meterWrap: {
    marginTop: 16,
    gap: 8,
  },
  whyBlock: {
    gap: 8,
  },
  whyToggle: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  whyText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
  evidence: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 8,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  evidencePip: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  evidenceLabel: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
  evidenceWeight: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  bannerWrap: {
    marginTop: 12,
  },
  transcript: {
    flex: 1,
    minHeight: 96,
    marginTop: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  transcriptTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 1.3,
  },
  transcriptBody: {
    padding: 14,
    gap: 8,
  },
  listening: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    fontStyle: 'italic',
  },
  bubble: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
    maxWidth: '94%',
  },
  bubbleText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
    paddingTop: 18,
  },
  controlButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endButton: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.95 }],
  },
});
