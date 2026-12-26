import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  Clock,
  FileText,
  Flag,
  type LucideIcon,
  MessageSquareText,
  Phone,
  PhoneOff,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Watch,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { ReportSheet } from '@/components/ReportSheet';
import { RiskScoreCard } from '@/components/RiskScoreCard';
import { ScriptSafeText } from '@/components/ScriptSafeText';
import { WEB_BOTTOM_INSET, WEB_TOP_INSET } from '@/components/ScreenHeader';
import { useCallHistory } from '@/context/CallHistoryContext';
import { useReports } from '@/context/ReportsContext';
import {
  assessCall,
  CREDIBILITY_LABEL,
  credibilityOf,
  REPORT_CATEGORIES,
  type RiskSignal,
} from '@/lib/callerReputation';
import { formatDurationLabel, formatTimestamp } from '@/lib/format';
import {
  fetchPostCallSummary,
  type SLMThreatLevel,
} from '@/lib/conversationAnalysis';

/**
 * Call detail — Sanket's security report for one caller.
 *
 * Reading order is deliberate and matches how a person decides whether to pick
 * up: who is calling -> how risky -> why -> what other people saw -> what
 * Sanket concludes -> what to do. Call metadata and the transcript sit
 * below that, because they are reference material, not the verdict.
 */
export default function CallDetailScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getCall } = useCallHistory();
  const { reportsFor, categoryFor, reportNumber } = useReports();

  const [sheetOpen, setSheetOpen] = useState<boolean>(false);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [summaryModel, setSummaryModel] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const call = getCall(String(id));

  const topInset = Platform.OS === 'web' ? WEB_TOP_INSET : insets.top;
  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 16);

  const number = call?.number ?? '';
  const extraReports = number ? reportsFor(number) : 0;
  const myCategoryId = number ? categoryFor(number) : null;

  const assessment = useMemo(() => {
    if (!call) return null;
    return assessCall({
      number: call.number,
      name: call.name,
      analyzed: call.analyzed,
      transcriptScore: call.riskScore,
      transcriptFlags: call.flags,
      extraReports,
    });
  }, [call, extraReports]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const header = (
    <View style={[styles.navbar, { paddingTop: topInset + 6 }]}>
      <Pressable
        onPress={goBack}
        hitSlop={12}
        testID="detail-back"
        style={({ pressed }) => [
          styles.backButton,
          { backgroundColor: colors.card, borderColor: colors.border },
          pressed && styles.pressed,
        ]}
      >
        <ChevronLeft size={20} color={colors.foreground} />
      </Pressable>
      <Text style={[styles.navTitle, { color: colors.mutedForeground }]}>
        Caller report
      </Text>
      <View style={styles.navSpacer} />
    </View>
  );

  if (!call || !assessment) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        {header}
        <View style={styles.missing}>
          <AlertCircle size={26} color={colors.border} />
          <Text style={[styles.missingText, { color: colors.mutedForeground }]}>
            This call is no longer in your history.
          </Text>
        </View>
      </View>
    );
  }

  const { classification, community } = assessment;
  const risky =
    classification === 'LIKELY_FRAUD' || classification === 'SUSPICIOUS';
  const accent =
    classification === 'LIKELY_FRAUD'
      ? colors.destructive
      : classification === 'SUSPICIOUS'
        ? colors.warning
        : classification === 'SAFE'
          ? colors.success
          : colors.mutedForeground;

  const evidenceTitle = risky
    ? 'WHY IS THIS RISKY?'
    : assessment.scored
      ? 'WHAT WE CHECKED'
      : '';

  const explanationTitle = risky
    ? 'Why we’re warning you'
    : 'Why this looks safe';

  const myCategoryLabel = myCategoryId
    ? (REPORT_CATEGORIES.find((c) => c.id === myCategoryId)?.label ?? null)
    : null;

  const callAnyway = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    router.push({
      pathname: '/call/live',
      params: {
        name: call.name ?? '',
        number: call.number,
        direction: 'outgoing',
      },
    });
  };

  const decline = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }
    goBack();
  };

  const generateReportSummary = async () => {
    if (summaryLoading || !call.transcript.length) return;
    setSummaryLoading(true);
    setSummaryError(null);

    const threatLevel: SLMThreatLevel =
      classification === 'LIKELY_FRAUD'
        ? 'HIGH_RISK'
        : classification === 'SUSPICIOUS'
          ? 'SUSPICIOUS'
          : 'SAFE';
    const tactics = assessment.signals.map((s) => s.label);
    const events = call.transcript.map((line) => ({
      text: line.text,
      language: 'en' as const,
      timestamp: call.timestamp,
      speaker: 'caller' as const,
    }));

    const result = await fetchPostCallSummary(events, threatLevel, tactics, 'en-IN');
    if (result) {
      setSummaryText(result.summary);
      setSummaryModel(result.model);
    } else {
      setSummaryError(
        'Could not reach api-server (/api/call-summary). Start the server with SARVAM_API_KEY configured and try again.',
      );
    }
    setSummaryLoading(false);
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {header}

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: bottomInset + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ----------------------------------------------- caller identity */}
        <View style={styles.identity}>
          <Avatar
            label={assessment.displayName}
            size={54}
            color={classification === 'LIKELY_FRAUD' ? '#7F1D1D' : undefined}
          />
          <View style={styles.identityCopy}>
            <Text
              numberOfLines={1}
              style={[styles.callerName, { color: colors.foreground }]}
            >
              {assessment.displayName}
            </Text>
            <Text style={[styles.callerNumber, { color: colors.foreground }]}>
              {call.number}
            </Text>
            <Text
              style={[styles.callerCategory, { color: colors.mutedForeground }]}
            >
              {assessment.category}
            </Text>
          </View>
        </View>

        {/* ---------------------------------------------------- risk score */}
        <RiskScoreCard
          score={assessment.score}
          classification={assessment.classification}
          caption={assessment.summary}
        />

        {/* ------------------------------------------------------ evidence */}
        {assessment.signals.length > 0 ? (
          <View style={styles.section}>
            <Text
              style={[styles.sectionTitle, { color: colors.mutedForeground }]}
            >
              {evidenceTitle}
            </Text>
            <View style={styles.cardList}>
              {assessment.signals.map((signal) => (
                <EvidenceCard key={signal.id} signal={signal} />
              ))}
            </View>
          </View>
        ) : null}

        {/* -------------------------------------------- community intel */}
        {community ? (
          <View style={styles.section}>
            <Text
              style={[styles.sectionTitle, { color: colors.mutedForeground }]}
            >
              COMMUNITY INTELLIGENCE
            </Text>
            <View
              style={[
                styles.communityCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderRadius: colors.radius,
                },
              ]}
            >
              <View style={styles.communityHead}>
                <View
                  style={[
                    styles.iconWrap,
                    {
                      backgroundColor:
                        community.reports > 0
                          ? colors.destructiveSoft
                          : colors.successSoft,
                    },
                  ]}
                >
                  <Users
                    size={16}
                    color={
                      community.reports > 0
                        ? colors.destructive
                        : colors.success
                    }
                  />
                </View>
                <View style={styles.communityCopy}>
                  <Text
                    testID="community-count"
                    style={[
                      styles.communityHeadline,
                      { color: colors.foreground },
                    ]}
                  >
                    {community.reports === 0
                      ? 'No one has reported this number'
                      : `${community.reports} ${community.reports === 1 ? 'person' : 'people'} reported this number`}
                  </Text>
                  {community.lastReported ? (
                    <Text
                      style={[
                        styles.communitySub,
                        { color: colors.mutedForeground },
                      ]}
                    >
                      Last reported {community.lastReported}
                    </Text>
                  ) : null}
                </View>
              </View>

              {community.dominantCategory ? (
                <View style={styles.communityRow}>
                  <Text
                    style={[
                      styles.communityLabel,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    Most reported as
                  </Text>
                  <Text
                    style={[styles.communityValue, { color: colors.foreground }]}
                  >
                    {community.dominantCategory}
                  </Text>
                </View>
              ) : null}

              <View style={styles.communityRow}>
                <Text
                  style={[
                    styles.communityLabel,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Report credibility
                </Text>
                <View style={styles.credibility}>
                  {[0, 1, 2].map((step) => {
                    const level = credibilityOf(community.reports);
                    const filled =
                      (level === 'high' && step <= 2) ||
                      (level === 'moderate' && step <= 1) ||
                      (level === 'low' && step === 0);
                    return (
                      <View
                        key={step}
                        style={[
                          styles.credibilityPip,
                          {
                            backgroundColor: filled ? accent : colors.elevated,
                          },
                        ]}
                      />
                    );
                  })}
                  <Text
                    style={[styles.communityValue, { color: colors.foreground }]}
                  >
                    {CREDIBILITY_LABEL[credibilityOf(community.reports)]}
                  </Text>
                </View>
              </View>

              {myCategoryLabel ? (
                <View
                  style={[
                    styles.reportedChip,
                    { backgroundColor: colors.successSoft },
                  ]}
                >
                  <CheckCircle2 size={13} color={colors.success} />
                  <Text
                    style={[styles.reportedText, { color: colors.success }]}
                  >
                    You reported this number as {myCategoryLabel}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* --------------------------------------------------- explanation */}
        {assessment.explanation.length > 0 ? (
          <View
            style={[
              styles.explanation,
              {
                backgroundColor: colors.elevated,
                borderColor: accent + '55',
                borderRadius: colors.radius,
              },
            ]}
            testID="sanket-explanation"
          >
            <View style={styles.explanationHead}>
              <View style={[styles.iconWrap, { backgroundColor: accent + '22' }]}>
                <Sparkles size={16} color={accent} />
              </View>
              <View style={styles.explanationCopy}>
                <Text
                  style={[styles.explanationTitle, { color: colors.foreground }]}
                >
                  {explanationTitle}
                </Text>
                <Text
                  style={[
                    styles.explanationKicker,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Sanket Explanation
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.aiChip,
                { borderColor: colors.border, backgroundColor: colors.card },
              ]}
            >
              <Text
                style={[styles.aiChipText, { color: colors.mutedForeground }]}
              >
                AI-assisted explanation
              </Text>
            </View>

            {assessment.explanation.map((paragraph) => (
              <Text
                key={paragraph.slice(0, 24)}
                style={[styles.explanationBody, { color: colors.foreground }]}
              >
                {paragraph}
              </Text>
            ))}
          </View>
        ) : null}

        {/* -------------------------------------------- 1930 AI Incident Report */}
        {call.analyzed && call.transcript.length > 0 ? (
          <View
            style={[
              styles.explanation,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderRadius: colors.radius,
              },
            ]}
            testID="post-call-summary-card"
          >
            <View style={styles.explanationHead}>
              <View style={[styles.iconWrap, { backgroundColor: colors.elevated }]}>
                <FileText size={16} color={colors.foreground} />
              </View>
              <View style={styles.explanationCopy}>
                <Text style={[styles.explanationTitle, { color: colors.foreground }]}>
                  1930 Cybercrime Summary
                </Text>
                <Text
                  style={[styles.explanationKicker, { color: colors.mutedForeground }]}
                >
                  {summaryModel ? `Generated by ${summaryModel}` : 'Powered by Sarvam 105B'}
                </Text>
              </View>
            </View>

            {summaryText ? (
              <ScriptSafeText style={[styles.explanationBody, { color: colors.foreground }]}>
                {summaryText}
              </ScriptSafeText>
            ) : (
              <Pressable
                onPress={generateReportSummary}
                disabled={summaryLoading}
                testID="generate-summary-button"
                style={({ pressed }) => [
                  styles.secondaryAction,
                  { backgroundColor: colors.elevated, borderColor: colors.border },
                  (pressed || summaryLoading) && styles.actionPressed,
                ]}
              >
                {summaryLoading ? (
                  <ActivityIndicator size="small" color={colors.foreground} />
                ) : (
                  <Sparkles size={16} color={colors.foreground} />
                )}
                <Text style={[styles.secondaryActionText, { color: colors.foreground }]}>
                  {summaryLoading ? 'Generating summary…' : 'Generate Complaint Summary'}
                </Text>
              </Pressable>
            )}

            {summaryError ? (
              <Text style={[styles.summaryErrorText, { color: colors.warning }]}>
                {summaryError}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* ------------------------------------------------------- actions */}
        <View style={styles.actions}>
          <Pressable
            onPress={decline}
            testID="decline-call"
            style={({ pressed }) => [
              styles.primaryAction,
              { backgroundColor: colors.destructive },
              pressed && styles.actionPressed,
            ]}
          >
            <PhoneOff size={19} color="#FFFFFF" />
            <Text style={styles.primaryActionText}>Decline Call</Text>
          </Pressable>

          <Pressable
            onPress={() => setSheetOpen(true)}
            testID="report-number"
            style={({ pressed }) => [
              styles.secondaryAction,
              { backgroundColor: colors.card, borderColor: colors.border },
              pressed && styles.actionPressed,
            ]}
          >
            <Flag size={17} color={colors.foreground} />
            <Text
              style={[styles.secondaryActionText, { color: colors.foreground }]}
            >
              Report Number
            </Text>
          </Pressable>

          <Pressable
            onPress={callAnyway}
            testID="call-anyway"
            style={({ pressed }) => [
              styles.tertiaryAction,
              pressed && styles.pressed,
            ]}
          >
            <Phone size={14} color={colors.mutedForeground} />
            <Text
              style={[styles.tertiaryActionText, { color: colors.mutedForeground }]}
            >
              Call Anyway
            </Text>
          </Pressable>
        </View>

        {/* --------------------------------------------------- call meta */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            CALL DETAILS
          </Text>
          <View
            style={[
              styles.metaCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderRadius: colors.radius,
              },
            ]}
          >
            <MetaRow
              icon={call.direction === 'outgoing' ? ArrowUpRight : ArrowDownLeft}
              label="Type"
              value={
                call.direction === 'missed'
                  ? 'Missed call'
                  : call.direction === 'outgoing'
                    ? 'Outgoing call'
                    : 'Incoming call'
              }
              danger={call.direction === 'missed'}
            />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <MetaRow
              icon={Clock}
              label="When"
              value={formatTimestamp(call.timestamp)}
            />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <MetaRow
              icon={Watch}
              label="Duration"
              value={formatDurationLabel(call.durationSec)}
            />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <MetaRow
              icon={call.analyzed ? MessageSquareText : ShieldCheck}
              label="Screening"
              value={
                call.analyzed
                  ? 'Transcript screened on-device'
                  : 'Number checked on-device'
              }
            />
          </View>
        </View>

        {/* ---------------------------------------------------- transcript */}
        {call.analyzed && call.transcript.length > 0 ? (
          <View style={styles.section}>
            <Text
              style={[styles.sectionTitle, { color: colors.mutedForeground }]}
            >
              FULL TRANSCRIPT
            </Text>
            <View
              style={[
                styles.transcriptCard,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderRadius: colors.radius,
                },
              ]}
            >
              {call.transcript.map((line, index) => (
                <View
                  key={`${index}-${line.text.slice(0, 10)}`}
                  style={[
                    styles.line,
                    {
                      backgroundColor: line.flagged
                        ? colors.destructiveSoft
                        : colors.elevated,
                      borderColor: line.flagged
                        ? 'rgba(239,68,68,0.35)'
                        : 'transparent',
                    },
                  ]}
                >
                  {line.flagged ? (
                    <AlertTriangle
                      size={13}
                      color={colors.destructive}
                      style={styles.lineIcon}
                    />
                  ) : null}
                  {/* Transcripts may be Hindi; Inter has no Devanagari. */}
                  <ScriptSafeText
                    style={[styles.lineText, { color: colors.foreground }]}
                  >
                    {line.text}
                  </ScriptSafeText>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {!assessment.scored ? (
          <Text style={[styles.notScreened, { color: colors.mutedForeground }]}>
            Sanket has no reputation data for this number and the call was
            never screened, so there is nothing to show here.
          </Text>
        ) : null}
      </ScrollView>

      <ReportSheet
        visible={sheetOpen}
        number={call.number}
        onClose={() => setSheetOpen(false)}
        onSubmit={(categoryId) => reportNumber(call.number, categoryId)}
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Pieces                                                                     */
/* -------------------------------------------------------------------------- */

function EvidenceCard({ signal }: { signal: RiskSignal }) {
  const colors = useColors();

  const tint =
    signal.tone === 'critical'
      ? colors.destructive
      : signal.tone === 'caution'
        ? colors.warning
        : colors.success;

  const Icon =
    signal.tone === 'critical'
      ? AlertTriangle
      : signal.tone === 'caution'
        ? AlertCircle
        : UserCheck;

  return (
    <View
      style={[
        styles.evidenceCard,
        {
          backgroundColor: colors.card,
          borderColor: tint + '3D',
          borderRadius: colors.radius,
        },
      ]}
    >
      <View style={styles.evidenceHead}>
        <View style={[styles.evidenceIcon, { backgroundColor: tint + '1F' }]}>
          <Icon size={14} color={tint} />
        </View>
        <Text style={[styles.evidenceLabel, { color: colors.foreground }]}>
          {signal.label}
        </Text>
        {signal.weight !== null ? (
          <View style={[styles.weightChip, { backgroundColor: tint + '1F' }]}>
            <Text style={[styles.weightText, { color: tint }]}>
              +{signal.weight}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={[styles.evidenceBody, { color: colors.mutedForeground }]}>
        {signal.description}
      </Text>
    </View>
  );
}

function MetaRow({
  icon: Icon,
  label,
  value,
  danger,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  danger?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={styles.metaRow}>
      <Icon
        size={15}
        color={danger ? colors.destructive : colors.mutedForeground}
      />
      <Text style={[styles.metaLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
      <Text
        style={[
          styles.metaValue,
          { color: danger ? colors.destructive : colors.foreground },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  navTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
  },
  navSpacer: {
    width: 36,
  },
  pressed: {
    opacity: 0.6,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 16,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  identityCopy: {
    flex: 1,
    gap: 2,
  },
  callerName: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
    letterSpacing: -0.4,
  },
  callerNumber: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
  },
  callerCategory: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 1.3,
    paddingHorizontal: 2,
  },
  cardList: {
    gap: 9,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* evidence */
  evidenceCard: {
    borderWidth: 1,
    padding: 13,
    gap: 7,
  },
  evidenceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  evidenceIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evidenceLabel: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14.5,
  },
  weightChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  weightText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  evidenceBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
  },

  /* community */
  communityCard: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 12,
  },
  communityHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  communityCopy: {
    flex: 1,
    gap: 2,
  },
  communityHeadline: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14.5,
  },
  communitySub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
  },
  communityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  communityLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  communityValue: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
  },
  credibility: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  credibilityPip: {
    width: 14,
    height: 5,
    borderRadius: 3,
  },
  reportedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  reportedText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
  },

  /* explanation */
  explanation: {
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  explanationHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  explanationCopy: {
    flex: 1,
    gap: 1,
  },
  explanationTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
    letterSpacing: -0.2,
  },
  explanationKicker: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10.5,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  aiChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: -2,
  },
  aiChipText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10.5,
    letterSpacing: 0.2,
  },
  explanationBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
  },

  /* actions */
  actions: {
    gap: 10,
    paddingTop: 2,
  },
  primaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 54,
    borderRadius: 999,
  },
  primaryActionText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16.5,
    color: '#FFFFFF',
  },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    height: 48,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  secondaryActionText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
  },
  tertiaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
  },
  tertiaryActionText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
  },
  actionPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },

  /* meta */
  metaCard: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
  },
  metaLabel: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
  },
  metaValue: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },

  /* transcript */
  transcriptCard: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
  },
  lineIcon: {
    marginTop: 2,
  },
  lineText: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
  },
  notScreened: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 40,
  },
  missingText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  summaryErrorText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 17,
  },
});
