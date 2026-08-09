import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Check, ChevronRight, ShieldCheck, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WEB_BOTTOM_INSET } from '@/components/ScreenHeader';
import { REPORT_CATEGORIES } from '@/lib/callerReputation';

interface ReportSheetProps {
  visible: boolean;
  number: string;
  onClose: () => void;
  /** Called with the chosen category id once the user picks one. */
  onSubmit: (categoryId: string) => void;
}

/** How long the confirmation stays up before the sheet closes itself. */
const CONFIRM_MS = 1400;

/**
 * "Report this number" bottom sheet.
 *
 * Picking a category immediately confirms — there is no server round trip to
 * wait for, and no account to sign in to. The parent screen is responsible for
 * bumping the community count it displays.
 */
export function ReportSheet({
  visible,
  number,
  onClose,
  onSubmit,
}: ReportSheetProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [submitted, setSubmitted] = useState<boolean>(false);
  const slide = useRef(new Animated.Value(0)).current;
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bottomInset =
    Platform.OS === 'web' ? WEB_BOTTOM_INSET : Math.max(insets.bottom, 16);

  useEffect(() => {
    if (!visible) {
      setSubmitted(false);
      slide.setValue(0);
      return;
    }
    Animated.timing(slide, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [visible, slide]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  const choose = (categoryId: string) => {
    if (submitted) return;
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    onSubmit(categoryId);
    setSubmitted(true);
    closeTimer.current = setTimeout(onClose, CONFIRM_MS);
  };

  const translateY = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [420, 0],
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          testID="report-backdrop"
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              paddingBottom: bottomInset + 8,
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />

          {submitted ? (
            <View style={styles.confirm} testID="report-confirmation">
              <View
                style={[styles.confirmIcon, { backgroundColor: colors.successSoft }]}
              >
                <ShieldCheck size={26} color={colors.success} />
              </View>
              <Text style={[styles.confirmTitle, { color: colors.foreground }]}>
                Report submitted
              </Text>
              <Text
                style={[styles.confirmBody, { color: colors.mutedForeground }]}
              >
                Thanks — {number} has been added to your CallShield reports.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.header}>
                <View style={styles.headerCopy}>
                  <Text style={[styles.title, { color: colors.foreground }]}>
                    Report this number
                  </Text>
                  <Text
                    style={[styles.subtitle, { color: colors.mutedForeground }]}
                  >
                    Help protect other CallShield users.
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  testID="report-close"
                  style={({ pressed }) => [
                    styles.close,
                    { backgroundColor: colors.elevated },
                    pressed && styles.pressed,
                  ]}
                >
                  <X size={16} color={colors.mutedForeground} />
                </Pressable>
              </View>

              <Text style={[styles.number, { color: colors.mutedForeground }]}>
                {number}
              </Text>

              <View style={styles.list}>
                {REPORT_CATEGORIES.map((category) => (
                  <Pressable
                    key={category.id}
                    onPress={() => choose(category.id)}
                    testID={`report-${category.id}`}
                    style={({ pressed }) => [
                      styles.option,
                      {
                        backgroundColor: colors.elevated,
                        borderColor: colors.border,
                        borderRadius: colors.radius - 3,
                      },
                      pressed && styles.optionPressed,
                    ]}
                  >
                    <View style={styles.optionCopy}>
                      <Text
                        style={[
                          styles.optionLabel,
                          { color: colors.foreground },
                        ]}
                      >
                        {category.label}
                      </Text>
                      <Text
                        style={[
                          styles.optionDesc,
                          { color: colors.mutedForeground },
                        ]}
                      >
                        {category.description}
                      </Text>
                    </View>
                    <ChevronRight size={16} color={colors.border} />
                  </Pressable>
                ))}
              </View>

              <View style={styles.footNote}>
                <Check size={13} color={colors.mutedForeground} />
                <Text
                  style={[styles.footText, { color: colors.mutedForeground }]}
                >
                  Reports stay on your device. No account needed.
                </Text>
              </View>
            </>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(3, 6, 12, 0.72)',
  },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 14,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  headerCopy: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 19,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
  },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    marginTop: -6,
  },
  list: {
    gap: 8,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  optionPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.99 }],
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14.5,
  },
  optionDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 17,
  },
  footNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  footText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
  },
  confirm: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 26,
    paddingHorizontal: 20,
  },
  confirmIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 19,
  },
  confirmBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
