import React from 'react';
import { Tabs } from 'expo-router';

import FloatingCircleTabBar, { type GetTabIcon, type GetTabLabel } from '../../components/ui/FloatingCircleTabBar';

const HIDDEN = new Set([
  'job/[id]',
  'wedding-event/[weddingId]/[eventId]',
  'wedding-event/[weddingId]/[eventId]/index',
  'wedding-event/[weddingId]/[eventId]/chat',
]);

const getPhotographerIcon: GetTabIcon = (routeName, focused) => {
  switch (routeName) {
    case 'index':
      return focused ? 'briefcase' : 'briefcase-outline';
    case 'assignments':
      return focused ? 'list-circle' : 'list-circle-outline';
    case 'history':
      return focused ? 'time' : 'time-outline';
    case 'certificates':
      return focused ? 'ribbon' : 'ribbon-outline';
    case 'notifications':
      return focused ? 'notifications' : 'notifications-outline';
    case 'profile':
      return focused ? 'person' : 'person-outline';
    default:
      return 'ellipse-outline';
  }
};

const getCrewLabel: GetTabLabel = (routeName) => ({
  index: 'Jobs', assignments: 'Work', history: 'History', certificates: 'Certs',
  notifications: 'Alerts', profile: 'Profile',
})[routeName];

function PhotographerTabBar(props: any) {
  return (
    <FloatingCircleTabBar {...props} hiddenRouteNames={HIDDEN} getIcon={getPhotographerIcon} getLabel={getCrewLabel} />
  );
}

export default function PhotographerLayout() {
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
      tabBar={(props) => <PhotographerTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Jobs' }} />
      <Tabs.Screen name="assignments" options={{ title: 'Work' }} />
      <Tabs.Screen name="history" options={{ title: 'History' }} />
      <Tabs.Screen name="certificates" options={{ title: 'Certs' }} />
      <Tabs.Screen name="notifications" options={{ title: 'Alerts' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="job/[id]" options={{ href: null }} />
      <Tabs.Screen
        name="wedding-event/[weddingId]/[eventId]"
        options={{ href: null }}
      />
    </Tabs>
  );
}
