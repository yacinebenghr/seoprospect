'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase';

interface RealtimeNotification {
  type: 'audit-update' | 'lead-replied';
  payload: Record<string, unknown>;
  timestamp: string;
}

export function useRealtime() {
  const [notification, setNotification] = useState<RealtimeNotification | null>(null);

  useEffect(() => {
    const supabase = createClient();

    const auditChannel = supabase
      .channel('audit-updates')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'audits' },
        (payload) => {
          setNotification({
            type: 'audit-update',
            payload: payload.new as Record<string, unknown>,
            timestamp: new Date().toISOString(),
          });
        },
      )
      .subscribe();

    const leadChannel = supabase
      .channel('lead-replied')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'leads',
          filter: 'pipeline_status=eq.REPLIED',
        },
        (payload) => {
          setNotification({
            type: 'lead-replied',
            payload: payload.new as Record<string, unknown>,
            timestamp: new Date().toISOString(),
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(auditChannel);
      supabase.removeChannel(leadChannel);
    };
  }, []);

  return notification;
}
