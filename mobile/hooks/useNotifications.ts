import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ASYNC_STORAGE_KEYS } from '../constants';

// We must use the structural StoredNotification type matched throughout the system
import type { StoredNotification } from '../components/NotificationsList';

export function useNotifications() {
  const queryClient = useQueryClient();

  const { data: notifications = [], refetch, isLoading } = useQuery<StoredNotification[]>({
    queryKey: ['notifications'],
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.notifications);
      return raw ? JSON.parse(raw) : [];
    },
    refetchInterval: 2000, 
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const updated = notifications.map(n => ({ ...n, read: true }));
      await AsyncStorage.setItem(ASYNC_STORAGE_KEYS.notifications, JSON.stringify(updated));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const deleteNotification = useMutation({
    mutationFn: async (id: string) => {
      const updated = notifications.filter(n => n.id !== id);
      await AsyncStorage.setItem(ASYNC_STORAGE_KEYS.notifications, JSON.stringify(updated));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const updated = notifications.map(n => n.id === id ? { ...n, read: true } : n);
      await AsyncStorage.setItem(ASYNC_STORAGE_KEYS.notifications, JSON.stringify(updated));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const unreadCount = notifications.filter(n => !n.read).length;

  return { notifications, unreadCount, markAllRead, deleteNotification, markRead, refetch, isLoading };
}
