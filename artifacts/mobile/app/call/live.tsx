import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import {
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Volume1,
  Volume2,
  VolumeX,
  Zap,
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
  computeAdaptiveMonitoringState,
  detectRedFlags,
  scoreFromCategories,
  type CallChannelType,
  type DetectedFlag,
  type FlagCategory,
} from '@/lib/detectionEngine';
import {
  analyzeSLMIntent,
  fetchAlertAudio,
  logThreatTelemetry,
  type SLMIntentResult,
  type SLMThreatLevel,
} from '@/lib/conversationAnalysis';
import { formatDuration } from '@/lib/format';
import {
  getScenario,
  getScenarioForNumber,
  LINE_INTERVAL_MS,
  NORMAL_SCENARIO_ID,
} from '@/lib/scenarios';
import {
  LiveAcousticTranscriptProvider,
  LocalDemoTranscriptProvider,
  type TranscriptEvent,
  type TranscriptProvider,
} from '@/lib/transcriptProvider';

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
    channel?: string;
    mode?: 'live_acoustic' | 'simulated';
  }>();

  const callerName = params.name && params.name.length > 0 ? params.name : null;
  const requestedNumber = params.number || null;
  const isLiveAcousticMode = params.mode === 'live_acoustic' || !params.scenarioId;

  // Score reconciliation: a caller with a known reputation never scores lower
  // than that reputation, no matter how innocent the transcript sounds.
  const reputation = lookupReputation(requestedNumber);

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
  const channelType: CallChannelType =
    params.channel === 'voip_whatsapp'
      ? 'VOIP_WHATSAPP'
      : params.channel === 'voip_telegram'
        ? 'VOIP_TELEGRAM'
        : 'NATIVE';

  const [elapsed, setElapsed] = useState<number>(0);
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [events, setEvents] = useState<TranscriptEvent[]>([]);
  const [flags, setFlags] = useState<DetectedFlag[]>([]);
  const [riskScore, setRiskScore] = useState<number>(0);
  const [banner, setBanner] = useState<DetectedFlag | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [speaker, setSpeaker] = useState<boolean>(false);
  const [ended, setEnded] = useState<boolean>(false);
  const [whyOpen, setWhyOpen] = useState<boolean>(false);

  // Phase 0: Shielding, Speaker Nudge & Telemetry State
  const [isShieldActive, setIsShieldActive] = useState<boolean>(true);
  const [isAudioFaint, setIsAudioFaint] = useState<boolean>(false);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [showTelemetryHud, setShowTelemetryHud] = useState<boolean>(false);
  const [currentThreatLevel, setCurrentThreatLevel] = useState<SLMThreatLevel>('SAFE');
  const [slmResult, setSlmResult] = useState<SLMIntentResult | null>(null);
  const [hasEverFlaggedSuspicious, setHasEverFlaggedSuspicious] = useState<boolean>(false);
  const [lastDoubleTap, setLastDoubleTap] = useState<number>(0);
  const [voiceAlertText, setVoiceAlertText] = useState<string | null>(null);

  const scrollRef = useRef<ScrollView | null>(null);
  const categoriesRef = useRef<Set<FlagCategory>>(new Set());
  const bannerQueue = useRef<DetectedFlag[]>([]);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerShownAt = useRef<number>(0);
  const providerRef = useRef<TranscriptProvider | null>(null);
  const nudgeAnim = useRef(new Animated.Value(0)).current;
  const eventsRef = useRef<TranscriptEvent[]>([]);
  const linesRef = useRef<TranscriptLine[]>([]);
  const threatLevelRef = useRef<SLMThreatLevel>('SAFE');
  const voiceAlertFiredRef = useRef<boolean>(false);
  const alertAudioRef = useRef<{ pause: () => void } | null>(null);

  /* ---------------------------------------------------------------- timer */
  useEffect(() => {
    if (ended) return;
    const id = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [ended]);

  /* ------------------------------------------------ Speaker Nudge Animation */
  useEffect(() => {
    Animated.timing(nudgeAnim, {
      toValue: isAudioFaint ? 1 : 0,
      duration: 350,
      useNativeDriver: true,
    }).start();
  }, [isAudioFaint, nudgeAnim]);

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
    const shownFor = Date.now() - bannerShownAt.current;
    if (shownFor < BANNER_MIN_MS) return;
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = null;
    showNextBanner();
  }, [showNextBanner]);

  /* ------------------------------------------------- Adaptive Cost Gating */
  const adaptiveState = useMemo(() => {
    return computeAdaptiveMonitoringState({
      elapsedMs: elapsed * 1000,
      channelType,
      threatLevel: currentThreatLevel,
      hasEverFlaggedSuspicious,
    });
  }, [elapsed, channelType, currentThreatLevel, hasEverFlaggedSuspicious]);

  // Sync adaptive pause to audio provider
  useEffect(() => {
    if (providerRef.current?.setStreamingPaused) {
      providerRef.current.setStreamingPaused(!adaptiveState.isSttStreamingActive || !isShieldActive);
    }
  }, [adaptiveState.isSttStreamingActive, isShieldActive]);

  const triggerHighRiskVoiceAlert = useCallback(async (language?: string) => {
    if (voiceAlertFiredRef.current) return;
    voiceAlertFiredRef.current = true;

    const languageCode =
      language === 'ta' ? 'ta-IN' : language === 'en' ? 'en-IN' : 'hi-IN';
    const warningSentence =
      'Warning: real police or CBI never ask for UPI transfer or digital arrest over a call. Do not pay or share an OTP. Hang up now.';

    const alert = await fetchAlertAudio(warningSentence, languageCode, {
      translate: languageCode !== 'en-IN',
      sourceLanguageCode: 'en-IN',
    });
    if (!alert) return;

    setVoiceAlertText(alert.spoken_text);

    if (Platform.OS === 'web' && typeof globalThis !== 'undefined') {
      try {
        const AudioCtor = (globalThis as any).Audio;
        if (typeof AudioCtor === 'function') {
          const audio = new AudioCtor(`data:audio/wav;base64,${alert.audio_base64}`);
          alertAudioRef.current = audio;
          await audio.play();
        }
      } catch (err) {
        console.warn('[LiveCallScreen] Web audio alert playback deferred:', err);
      }
    }
  }, []);

  /* ------------------------------------------- Transcript Streaming Setup */
  useEffect(() => {
    if (ended || !isShieldActive) {
      providerRef.current?.stop();
      return;
    }

    let provider: TranscriptProvider;

    if (isLiveAcousticMode && Platform.OS !== 'android') {
      // Live Acoustic Audio Loop with AEC & Noise Suppression
      provider = new LiveAcousticTranscriptProvider();
    } else {
      // Local scripted / fallback provider
      provider = new LocalDemoTranscriptProvider({
        lines: scenario.lines,
        language: scenario.language,
        speaker: 'caller',
        firstDelayMs: 1000,
        intervalMs: LINE_INTERVAL_MS,
      });
    }

    provider.onAudioFaintChange = (faint) => {
      setIsAudioFaint(faint);
      if (faint && Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
    };

    provider.onAudioLevel = (lvl) => setAudioLevel(lvl);

    providerRef.current = provider;

    provider.start(async (event: TranscriptEvent) => {
      const nextEvents = [...eventsRef.current, event];
      eventsRef.current = nextEvents;
      setEvents(nextEvents);

      // 1. Run deterministic regex & keyword red-flag evaluation
      const spokenLines = linesRef.current.map((l) => l.text);
      const detected = detectRedFlags(event.text, spokenLines);

      const hasFlag = detected.length > 0;
      const nextLines = [...linesRef.current, { text: event.text, flagged: hasFlag }];
      linesRef.current = nextLines;
      setLines(nextLines);

      const fresh = detected.filter(
        (flag) => !categoriesRef.current.has(flag.category),
      );
      if (fresh.length > 0) {
        fresh.forEach((flag) => categoriesRef.current.add(flag.category));
        setFlags((prev) => [...prev, ...fresh]);
        setRiskScore(scoreFromCategories(Array.from(categoriesRef.current)));
        fresh.forEach(enqueueBanner);
        setHasEverFlaggedSuspicious(true);
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        }
      }

      // 2. Run Sarvam Prism threat evaluation via api-server with Fail-Safe hold
      try {
        const slmVerdict = await analyzeSLMIntent(
          nextEvents,
          threatLevelRef.current,
          event.t_chunk_sent,
        );
        setSlmResult(slmVerdict);
        threatLevelRef.current = slmVerdict.threat_level;
        setCurrentThreatLevel(slmVerdict.threat_level);

        if (slmVerdict.threat_level !== 'SAFE') {
          setHasEverFlaggedSuspicious(true);
        }

        if (slmVerdict.threat_level === 'HIGH_RISK') {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            if (Platform.OS === 'android') {
              Vibration.vibrate([0, 400, 200, 400, 200, 600]);
            }
          }
          void triggerHighRiskVoiceAlert(event.language);
        }
      } catch (err) {
        console.warn('[LiveCallScreen] SLM analysis deferred to fail-safe:', err);
      }
    });

    return () => {
      provider.stop();
      providerRef.current = null;
      alertAudioRef.current?.pause();
      alertAudioRef.current = null;
    };
  }, [ended, isShieldActive, isLiveAcousticMode, scenario, enqueueBanner, triggerHighRiskVoiceAlert]);

  /* ---------------------------------------------------------- Assessment */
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

  /* ------------------------------------------------------------- End Call */
  const endCall = useCallback(async () => {
    if (ended) return;
    setEnded(true);
    providerRef.current?.stop();

    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    }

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

    // Persist full latency and monitoring mode telemetry to backend
    logThreatTelemetry({
      callId: record.id,
      threatLevel: currentThreatLevel,
      tacticDetected: flags.map((f) => f.label).join(', ') || slmResult?.tactics_detected.join(', ') || 'NONE',
      confidenceScore: slmResult?.confidence_score ?? (finalScore >= 50 ? 0.95 : 0.85),
      languageCode: events[0]?.language || 'hi-IN',
      sttLatencyMs: slmResult?.latency_ms?.stt_latency_ms,
      slmInferenceMs: slmResult?.latency_ms?.slm_inference_ms,
      totalE2eLatencyMs: slmResult?.latency_ms?.total_e2e_latency_ms,
      monitoringMode: adaptiveState.mode,
      detectionWindow: adaptiveState.detectionWindow,
    }).catch((e) => console.warn('Telemetry persistence error:', e));

    router.replace(`/call/${record.id}`);
  }, [
    addCall,
    assessment.score,
    callerName,
    callerNumber,
    currentThreatLevel,
    direction,
    elapsed,
    ended,
    events,
    flags,
    lines,
    riskScore,
    router,
    slmResult,
    adaptiveState,
  ]);

  const handleRiskCardDoubleTap = () => {
    const now = Date.now();
    if (now - lastDoubleTap < 350) {
      setShowTelemetryHud((prev) => !prev);
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
    }
    setLastDoubleTap(now);
  };

  const topInset = Platform.OS === 'web' ? WEB_TOP_INSET : insets.top;
  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 12);

  const displayScore = assessment.score ?? 0;
  const classification = assessment.classification;
  const danger = classification === 'LIKELY_FRAUD';
  const risky = danger || classification === 'SUSPICIOUS';
  const reason = riskReason(assessment);
  const evidence = assessment.signals.slice(0, 3);

  const e2eLatency = slmResult?.latency_ms?.total_e2e_latency_ms ?? 0;
  const latencyTone =
    e2eLatency <= 750 ? colors.success : e2eLatency <= 1000 ? colors.warning : colors.destructive;

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: topInset + 10 },
      ]}
    >
      {/* ------------------------------------------------ Header / Shield Status */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => setIsShieldActive((prev) => !prev)}
          testID="manual-shield-toggle"
          style={({ pressed }) => [
            styles.shieldPill,
            {
              backgroundColor: isShieldActive ? 'rgba(16,185,129,0.14)' : colors.elevated,
              borderColor: isShieldActive ? colors.success : colors.border,
            },
            pressed && styles.pressed,
          ]}
        >
          {isShieldActive ? (
            <ShieldCheck size={14} color={colors.success} />
          ) : (
            <Shield size={14} color={colors.mutedForeground} />
          )}
          <Text
            style={[
              styles.shieldPillText,
              { color: isShieldActive ? colors.success : colors.mutedForeground },
            ]}
          >
            {isShieldActive ? 'Live Shield Active' : 'Shield Paused'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setShowTelemetryHud((prev) => !prev)}
          testID="hud-toggle"
          style={[styles.hudPill, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Zap size={12} color={colors.warning} />
          <Text style={[styles.hudPillText, { color: colors.foreground }]}>
            {e2eLatency > 0 ? `${e2eLatency}ms` : 'HUD'}
          </Text>
        </Pressable>
      </View>

      {/* --------------------------------------------- Voice Alert Indicator */}
      {voiceAlertText ? (
        <View
          testID="bulbul-voice-alert"
          style={[
            styles.voiceAlertBanner,
            { backgroundColor: colors.destructiveSoft, borderColor: colors.destructive },
          ]}
        >
          <Volume2 size={15} color={colors.destructive} />
          <Text numberOfLines={2} style={[styles.voiceAlertText, { color: colors.foreground }]}>
            {voiceAlertText}
          </Text>
        </View>
      ) : null}

      {/* --------------------------------------------- Speaker Nudge Banner */}
      <Animated.View
        style={[
          styles.nudgeBanner,
          {
            opacity: nudgeAnim,
            transform: [
              {
                translateY: nudgeAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-16, 0],
                }),
              },
            ],
          },
        ]}
        pointerEvents={isAudioFaint ? 'auto' : 'none'}
      >
        <View style={styles.nudgeContent}>
          <Volume2 size={18} color="#F59E0B" />
          <Text style={styles.nudgeText}>
            🔊 Switch to Speakerphone for Real-Time AI Call Shielding
          </Text>
        </View>
      </Animated.View>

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
            size={risky ? 64 : 80}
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
          {direction === 'outgoing' ? 'Outgoing' : 'Incoming'} · {adaptiveState.statusLabel}
        </Text>
        <Text style={[styles.timer, { color: colors.foreground }]}>
          {formatDuration(elapsed)}
        </Text>
      </View>

      {/* --------------------------------------------------- Sanket Meter */}
      <Pressable onPress={handleRiskCardDoubleTap} style={styles.meterWrap}>
        <RiskScoreCard
          score={displayScore}
          classification={classification}
          caption={reason}
          size={risky ? 'large' : 'compact'}
        />

        {/* -------------------------------- Telemetry & Latency Debug HUD */}
        {showTelemetryHud ? (
          <View
            style={[
              styles.hudContainer,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.hudHead}>
              <Text style={[styles.hudTitle, { color: colors.mutedForeground }]}>
                REAL-TIME TELEMETRY & LATENCY HUD
              </Text>
              <View style={[styles.statusPip, { backgroundColor: latencyTone }]} />
            </View>

            <View style={styles.hudGrid}>
              <View style={styles.hudCell}>
                <Text style={[styles.hudMetricLabel, { color: colors.mutedForeground }]}>
                  Total E2E
                </Text>
                <Text style={[styles.hudMetricVal, { color: latencyTone }]}>
                  {e2eLatency > 0 ? `${e2eLatency} ms` : '—'}
                </Text>
              </View>

              <View style={styles.hudCell}>
                <Text style={[styles.hudMetricLabel, { color: colors.mutedForeground }]}>
                  Sarvam STT
                </Text>
                <Text style={[styles.hudMetricVal, { color: colors.foreground }]}>
                  {slmResult?.latency_ms?.stt_latency_ms
                    ? `${slmResult.latency_ms.stt_latency_ms} ms`
                    : '—'}
                </Text>
              </View>

              <View style={styles.hudCell}>
                <Text style={[styles.hudMetricLabel, { color: colors.mutedForeground }]}>
                  SLM Inference
                </Text>
                <Text style={[styles.hudMetricVal, { color: colors.foreground }]}>
                  {slmResult?.latency_ms?.slm_inference_ms
                    ? `${slmResult.latency_ms.slm_inference_ms} ms`
                    : '—'}
                </Text>
              </View>

              <View style={styles.hudCell}>
                <Text style={[styles.hudMetricLabel, { color: colors.mutedForeground }]}>
                  Vectors
                </Text>
                <Text style={[styles.hudMetricVal, { color: colors.warning }]}>
                  {slmResult?.corroborated_signals_count ?? 0}
                </Text>
              </View>
            </View>

            <View style={styles.hudFooter}>
              <Text style={[styles.hudFooterText, { color: colors.mutedForeground }]}>
                Sampling: {adaptiveState.mode} ({adaptiveState.detectionWindow})
              </Text>
            </View>
          </View>
        ) : null}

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
      </Pressable>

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
          <View
            style={[
              styles.liveDot,
              {
                backgroundColor: isShieldActive && adaptiveState.isSttStreamingActive
                  ? colors.success
                  : colors.mutedForeground,
              },
            ]}
          />
          <Text
            style={[styles.transcriptTitle, { color: colors.mutedForeground }]}
          >
            {isShieldActive
              ? adaptiveState.isSttStreamingActive
                ? 'LIVE ACOUSTIC SHIELDING'
                : 'DOWNSHIFTED SAMPLING (PAUSED)'
              : 'SHIELD PAUSED'}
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
              {isShieldActive ? 'Listening to conversation…' : 'Press "Start Shield" to monitor call'}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  shieldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  shieldPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
  hudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hudPillText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  nudgeBanner: {
    backgroundColor: '#78350F',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  nudgeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nudgeText: {
    flex: 1,
    color: '#FEF3C7',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    lineHeight: 17,
  },
  callerBlock: {
    alignItems: 'center',
    gap: 4,
  },
  avatarRing: {
    padding: 4,
    borderRadius: 999,
    borderWidth: 2,
    marginBottom: 6,
  },
  callerName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 22,
    letterSpacing: -0.4,
  },
  callerMeta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
  },
  timer: {
    fontFamily: 'Inter_500Medium',
    fontSize: 16,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  meterWrap: {
    marginTop: 12,
    gap: 8,
  },
  hudContainer: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  hudHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.1,
  },
  statusPip: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  hudGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudCell: {
    gap: 2,
  },
  hudMetricLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 10.5,
  },
  hudMetricVal: {
    fontFamily: 'Inter_700Bold',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  hudFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
    paddingTop: 6,
  },
  hudFooterText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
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
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  whyText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
  },
  evidence: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingVertical: 10,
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
    fontSize: 12,
  },
  evidenceWeight: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  bannerWrap: {
    marginTop: 8,
  },
  transcript: {
    flex: 1,
    minHeight: 90,
    marginTop: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  transcriptTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.1,
  },
  transcriptBody: {
    padding: 12,
    gap: 8,
  },
  listening: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    fontStyle: 'italic',
  },
  bubble: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
    maxWidth: '94%',
  },
  bubbleText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 19,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
    paddingTop: 14,
  },
  controlButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceAlertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  voiceAlertText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.95 }],
  },
});
