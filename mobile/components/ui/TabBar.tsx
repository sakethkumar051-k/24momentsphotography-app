import React from 'react';

import FloatingCircleTabBar, {
  type GetTabIcon,
  type GetTabLabel,
} from './FloatingCircleTabBar';

// Anything that should not appear as a visible tab.
const HIDDEN_TAB_ROUTES = new Set([
  'book',
  'booking/[id]',
  'booking/[id]/index',
  'booking/[id]/chat',
  'booking-confirmed',
  'wedding-inquiry',
  'wedding-submitted',
  'wedding/[id]/index',
  'wedding/[id]/chat',
]);

const getIcon: GetTabIcon = (routeName, focused) => {
  switch (routeName) {
    case 'index':
      return focused ? 'home' : 'home-outline';
    case 'weddings':
      return focused ? 'heart' : 'heart-outline';
    case 'bookings':
      return focused ? 'ticket' : 'ticket-outline';
    case 'notifications':
      return focused ? 'notifications' : 'notifications-outline';
    case 'profile':
      return focused ? 'person' : 'person-outline';
    default:
      return 'ellipse-outline';
  }
};

const getLabel: GetTabLabel = (routeName) => {
  switch (routeName) {
    case 'index':
      return 'Home';
    case 'weddings':
      return 'Weddings';
    case 'bookings':
      return 'Bookings';
    case 'notifications':
      return 'Alerts';
    case 'profile':
      return 'Profile';
    default:
      return undefined;
  }
};

export default function TabBar(props: any) {
  const route = props.state.routes[props.state.index]?.name;
  // Full-screen flows (forms, confirmations, chat) own the whole screen.
  if (['book', 'wedding-inquiry', 'booking-confirmed', 'wedding-submitted', 'booking/[id]/chat', 'wedding/[id]/chat'].includes(route)) return null;
  return (
    <FloatingCircleTabBar
      {...props}
      hiddenRouteNames={HIDDEN_TAB_ROUTES}
      getIcon={getIcon}
      getLabel={getLabel}
    />
  );
}
