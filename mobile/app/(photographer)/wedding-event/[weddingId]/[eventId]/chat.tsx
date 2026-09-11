import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import StudioThreadScreen from '../../../../../components/StudioThreadScreen';

function param(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default function WeddingEventChatScreen() {
  const { weddingId, eventId } = useLocalSearchParams<{
    weddingId: string;
    eventId: string;
  }>();
  const wid = param(weddingId);
  const eid = param(eventId);
  return (
    <StudioThreadScreen
      parentType="weddingEvent"
      parentId={`${wid}__${eid}`}
      title="Crew chat"
      emptyBody="Coordinate with the studio and the rest of the crew on this event. The couple does not see this thread."
    />
  );
}
