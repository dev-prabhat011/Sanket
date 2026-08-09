import React from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { WEB_BOTTOM_INSET, WEB_TOP_INSET } from '@/components/ScreenHeader';
import { useCallHistory } from '@/context/CallHistoryContext';
import { formatDurationLabel, formatTimestamp } from '@/lib/format';

export default function CallDetailScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getCall } = useCallHistory();

  const call = getCall(String(id));

  const topInset = Platform.OS === 'web' ? WEB_TOP_INSET : insets.top;
  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 16);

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
        <Feather name="chevron-left" size={20} color={colors.foreground} />
      </Pressable>
      <Text style={[styles.navTitle, { color: colors.mutedForeground }]}>
        Call details
      </Text>
      <View style={styles.navSpacer} />
    </View>
  );

  if (!call) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        {header}
        <View style={styles.missing}>
          <Feather name="alert-circle" size={26} color={colors.border} />
          <Text style={[styles.missingText, { color: colors.mutedForeground }]}>
            This call is no longer in your history.
          </Text>
        </View>
      </View>
    );
  }

  const displayName = call.name ?? call.number;
  const fraud = call.flagged;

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
        {/* -------------------------------------------------- caller summary */}
        <View style={styles.callerBlock}>
          <Avatar
            label={displayName}
            size={72}
            color={fraud ? '#7F1D1D' : undefined}
          />
          <Text style={[styles.callerName, { color: colors.foreground }]}>
            {displayName}
          </Text>
          {call.name ? (
            <Text style={[styles.callerSub, { color: colors.mutedForeground }]}>
              {call.number}
            </Text>
          ) : null}
        </View>

        {/* -------------------------------------------------------- verdict */}
        {call.analyzed ? (
          <View
            style={[
              styles.verdict,
              {
                backgroundColor: fraud
                  ? colors.destructiveSoft
                  : colors.successSoft,
                borderColor: fraud
                  ? 'rgba(239,68,68,0.4)'
                  : 'rgba(34,197,94,0.35)',
                borderRadius: colors.radius,
              },
            ]}
          >
            <Feather
              name={fraud ? 'alert-triangle' : 'check-circle'}
              size={22}
              color={fraud ? colors.destructive : colors.success}
            />
            <View style={styles.verdictCopy}>
              <Text
                style={[
                  styles.verdictTitle,
                  { color: fraud ? colors.destructive : colors.success },
                ]}
              >
                {fraud
                  ? 'This call showed signs of fraud'
                  : 'No red flags detected'}
              </Text>
              <Text
                style={[styles.verdictSub, { color: colors.mutedForeground }]}
              >
                Risk score {call.riskScore}/100 ·{' '}
                {call.flags.length === 0
                  ? 'no categories triggered'
                  : `${call.flags.length} category${call.flags.length > 1 ? 'ies' : ''} triggered`}
              </Text>
            </View>
          </View>
        ) : null}

        {/* ------------------------------------------------------- call meta */}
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
            icon={
              call.direction === 'outgoing' ? 'arrow-up-right' : 'arrow-down-left'
            }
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
            icon="clock"
            label="When"
            value={formatTimestamp(call.timestamp)}
          />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <MetaRow
            icon="watch"
            label="Duration"
            value={formatDurationLabel(call.durationSec)}
          />
        </View>

        {/* --------------------------------------------------------- flags */}
        {call.analyzed && call.flags.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
              RED FLAGS RAISED
            </Text>
            <View style={styles.flagList}>
              {call.flags.map((flag) => (
                <View
                  key={flag.category}
                  style={[
                    styles.flagCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: 'rgba(239,68,68,0.28)',
                      borderRadius: colors.radius,
                    },
                  ]}
                >
                  <View style={styles.flagHead}>
                    <Feather
                      name="alert-octagon"
                      size={15}
                      color={colors.destructive}
                    />
                    <Text
                      style={[styles.flagLabel, { color: colors.foreground }]}
                    >
                      {flag.label}
                    </Text>
                    <Text
                      style={[styles.flagWeight, { color: colors.destructive }]}
                    >
                      +{flag.weight}
                    </Text>
                  </View>
                  <Text
                    style={[styles.flagAction, { color: colors.mutedForeground }]}
                  >
                    {flag.action}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* ---------------------------------------------------- transcript */}
        {call.analyzed && call.transcript.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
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
                    <Feather
                      name="alert-triangle"
                      size={13}
                      color={colors.destructive}
                      style={styles.lineIcon}
                    />
                  ) : null}
                  <Text
                    style={[styles.lineText, { color: colors.foreground }]}
                  >
                    {line.text}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {!call.analyzed ? (
          <Text style={[styles.notScreened, { color: colors.mutedForeground }]}>
            This call was placed before screening was available, so there is no
            transcript to review.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function MetaRow({
  icon,
  label,
  value,
  danger,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  label: string;
  value: string;
  danger?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={styles.metaRow}>
      <Feather
        name={icon}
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
    paddingTop: 8,
    gap: 18,
  },
  callerBlock: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  callerName: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 21,
    letterSpacing: -0.3,
  },
  callerSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  verdict: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderWidth: 1,
  },
  verdictCopy: {
    flex: 1,
    gap: 3,
  },
  verdictTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 22,
  },
  verdictSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
  },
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
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 1.3,
    paddingHorizontal: 2,
  },
  flagList: {
    gap: 10,
  },
  flagCard: {
    borderWidth: 1,
    padding: 14,
    gap: 7,
  },
  flagHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flagLabel: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14.5,
  },
  flagWeight: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
  },
  flagAction: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
  },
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
});
