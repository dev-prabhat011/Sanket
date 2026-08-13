import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { BlurView } from 'expo-blur';
import { Clock, Grid3X3, Users } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { WEB_BOTTOM_INSET } from '@/components/ScreenHeader';

/**
 * Sanket uses the classic Tabs bar on every platform (rather than iOS 26
 * NativeTabs) because the dialer's dark identity has to hold across the tab
 * bar, and liquid glass cannot be tinted.
 */
export default function TabLayout() {
  const colors = useColors();
  const isIOS = Platform.OS === 'ios';
  const isWeb = Platform.OS === 'web';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: {
          fontFamily: 'Inter_500Medium',
          fontSize: 11,
        },
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: isIOS ? 'transparent' : colors.background,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 50 + WEB_BOTTOM_INSET } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView
              intensity={40}
              tint="dark"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: 'rgba(11,14,20,0.72)' },
              ]}
            />
          ) : null,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Recents',
          tabBarIcon: ({ color, size }: { color: string; size?: number }) => (
            <Clock size={size ?? 22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="contacts"
        options={{
          title: 'Contacts',
          tabBarIcon: ({ color, size }: { color: string; size?: number }) => (
            <Users size={size ?? 22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="keypad"
        options={{
          title: 'Keypad',
          tabBarIcon: ({ color, size }: { color: string; size?: number }) => (
            <Grid3X3 size={size ?? 22} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
