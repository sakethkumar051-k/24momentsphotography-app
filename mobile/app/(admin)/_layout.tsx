import React from 'react';
import { Tabs } from 'expo-router';

import FloatingCircleTabBar, { type GetTabIcon, type GetTabLabel } from '../../components/ui/FloatingCircleTabBar';

const HIDDEN = new Set([
  'wedding/[id]',
  'booking/[id]',
  'crew',
  'storage',
  'schedule',
  'profile',
  'assign-work',
  'finance',
  'crew-chat/[weddingId]/[eventId]',
]);

const getAdminIcon: GetTabIcon = (routeName, focused) => {
  switch (routeName) {
    case 'index':
      return focused ? 'home' : 'home-outline';
    case 'live':
      return focused ? 'radio' : 'radio-outline';
    case 'jobs':
      return focused ? 'briefcase' : 'briefcase-outline';
    case 'notifications':
      return focused ? 'notifications' : 'notifications-outline';
    case 'more':
      return focused ? 'grid' : 'grid-outline';
    default:
      return 'ellipse-outline';
  }
};

const getAdminLabel: GetTabLabel = (routeName) => ({
  index: 'Home', live: 'Live', jobs: 'Jobs', notifications: 'Alerts', more: 'More',
})[routeName];

function AdminTabBar(props: any) {
  return (
    <FloatingCircleTabBar {...props} hiddenRouteNames={HIDDEN} getIcon={getAdminIcon} getLabel={getAdminLabel} />
  );
}

export default function AdminLayout() {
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
      tabBar={(props) => <AdminTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="live" options={{ title: 'Live' }} />
      <Tabs.Screen name="jobs" options={{ title: 'Jobs' }} />
      <Tabs.Screen name="notifications" options={{ title: 'Alerts' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
      <Tabs.Screen name="wedding/[id]" options={{ href: null }} />
      <Tabs.Screen name="booking/[id]" options={{ href: null }} />
      <Tabs.Screen name="crew" options={{ href: null }} />
      <Tabs.Screen name="storage" options={{ href: null }} />
      <Tabs.Screen name="schedule" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="assign-work" options={{ href: null }} />
      <Tabs.Screen name="finance" options={{ href: null }} />
      <Tabs.Screen
        name="crew-chat/[weddingId]/[eventId]"
        options={{ href: null }}
      />
    </Tabs>
  );
}
