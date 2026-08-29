'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase';
import { useAuthStore } from '@/store';

interface RealtimeNotification {
  type: 'audit-update' | 'lead-replied';
  payload: Record<string, unknown>;
  timestamp: string;
}

/**
 * Écoute les canaux broadcast Supabase SCOPÉS PAR UTILISATEUR
 * (`user:{id}:audit-updates`, `user:{id}:lead-replied`) — le backend émet sur
 * ces mêmes canaux. Jamais de canal global : n'importe quel client connaissant
 * l'URL Supabase + la clé anon pourrait l'écouter (fuite trans-tenant).
 */
export function useRealtime() {
  const [notification, setNotification] = useState<RealtimeNotification | null>(null);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (!userId) return;

    const supabase = createClient();

    const auditChannel = supabase
      .channel(`user:${userId}:audit-updates`)
      .on('broadcast', { event: 'update' }, ({ payload }) => {
        setNotification({
          type: 'audit-update',
          payload: payload as Record<string, unknown>,
          timestamp: new Date().toISOString(),
        });
      })
      .subscribe();

    const leadChannel = supabase
      .channel(`user:${userId}:lead-replied`)
      .on('broadcast', { event: 'update' }, ({ payload }) => {
        setNotification({
          type: 'lead-replied',
          payload: payload as Record<string, unknown>,
          timestamp: new Date().toISOString(),
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(auditChannel);
      supabase.removeChannel(leadChannel);
    };
  }, [userId]);

  return notification;
}
