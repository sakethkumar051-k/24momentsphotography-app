import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import StudioThreadScreen from '../../../../components/StudioThreadScreen';

function param(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default function WeddingChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <StudioThreadScreen
      parentType="wedding"
      parentId={param(id)}
      familyFilter
      emptyBody="Say hello — the studio team is here to help with anything about your wedding."
    />
  );
}
