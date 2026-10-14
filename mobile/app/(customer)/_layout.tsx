import React from 'react';
import { Tabs } from 'expo-router';
import { TabBar } from '../../components/ui';

export default function CustomerLayout() {
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
        },
      }}
      tabBar={(props) => <TabBar {...props} />}
    >
      {/* Visible tabs */}
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="weddings" options={{ title: 'Weddings' }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings' }} />
      <Tabs.Screen name="notifications" options={{ title: 'Alerts' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />

      {/* Hidden routes (not tabs) */}
      <Tabs.Screen name="book" options={{ href: null }} />
      <Tabs.Screen name="booking/[id]/index" options={{ href: null }} />
      <Tabs.Screen name="booking/[id]/chat" options={{ href: null }} />
      <Tabs.Screen name="booking-confirmed" options={{ href: null }} />
      <Tabs.Screen name="wedding-inquiry" options={{ href: null }} />
      <Tabs.Screen name="wedding-submitted" options={{ href: null }} />
      <Tabs.Screen name="wedding/[id]/index" options={{ href: null }} />
      <Tabs.Screen name="wedding/[id]/chat" options={{ href: null }} />
    </Tabs>
  );
}
