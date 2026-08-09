import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Mic, MicOff, PhoneOff, Volume1, Volume2 } from 'lucide-react-native';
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
import { classifyScore, lookupReputation } from '@/lib/callerReputation';
import {
  detectRedFlags,
  scoreFromCategories,
  type DetectedFlag,
  type FlagCategory,
} from '@/lib/detectionEngine';
import { formatDuration } from '@/lib/format';
import { getScenario, LINE_INTERVAL_MS } from '@/lib/scenarios';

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

  const scenario = getScenario(params.scenarioId);
  const callerName = params.name && params.name.length > 0 ? params.name : null;
  const callerNumber = params.number || scenario.callerNumber;
  const direction: CallDirection =
    params.direction === 'outgoing' ? 'outgoing' : 'incoming';
  const displayName = callerName ?? callerNumber;

  // Score reconciliation: a caller with a known reputation never scores lower
  // than that reputation, no matter how innocent the transcript sounds.
  const reputation = lookupReputation(callerNumber);

  const [elapsed, setElapsed] = useState<number>(0);
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [flags, setFlags] = useState<DetectedFlag[]>([]);
  const [riskScore, setRiskScore] = useState<number>(0);
  const [banner, setBanner] = useState<DetectedFlag | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [speaker, setSpeaker] = useState<boolean>(false);
  const [ended, setEnded] = useState<boolean>(false);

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

  /* ------------------------------------------------------------- end call */
  const endCall = useCallback(async () => {
    if (ended) return;
    setEnded(true);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }

    // Persist the reconciled score so Recents and the caller report agree.
    const finalScore = Math.max(reputation?.score ?? 0, riskScore);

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
    callerName,
    callerNumber,
    direction,
    elapsed,
    ended,
    flags,
    lines,
    reputation,
    riskScore,
    router,
  ]);

  const topInset = Platform.OS === 'web' ? WEB_TOP_INSET : insets.top;
  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 12);
  // Same reconciliation and the same classification thresholds the caller
  // report uses, so a caller never changes verdict between the two screens.
  const displayScore = Math.max(reputation?.score ?? 0, riskScore);
  const classification = classifyScore(displayScore);
  const danger = classification === 'LIKELY_FRAUD';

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
            size={92}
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

      {/* -------------------------------------------------------- risk meter */}
      <View style={styles.meterWrap}>
        <RiskScoreCard
          score={displayScore}
          classification={classification}
          size="compact"
        />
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
    marginTop: 20,
  },
  bannerWrap: {
    marginTop: 14,
  },
  transcript: {
    flex: 1,
    marginTop: 14,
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
