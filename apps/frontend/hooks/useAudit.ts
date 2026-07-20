'use client';

import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { createClient } from '@/lib/supabase';
import { Audit, RunAuditDto } from '@seoprospect/shared';

export function useRunAudit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: RunAuditDto): Promise<{ auditId: string; queued: boolean }> => {
      const { data } = await api.post('/audits/run', dto);
      return data;
    },
    onSuccess: (_data, dto) => {
      queryClient.invalidateQueries({ queryKey: ['audit', dto.leadId] });
      queryClient.invalidateQueries({ queryKey: ['lead', dto.leadId] });
      // Lead detail page card ("Dernier audit" / "Audit en cours") + audit page history
      queryClient.invalidateQueries({ queryKey: ['latest-audit', dto.leadId] });
      queryClient.invalidateQueries({ queryKey: ['lead-audits', dto.leadId] });
      // An audit consumes quota — refresh sidebar + QuotaBanner
      queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
    },
  });
}

export function useAudit(auditId: string) {
  return useQuery({
    queryKey: ['audit-detail', auditId],
    queryFn: async (): Promise<Audit> => {
      const { data } = await api.get(`/audits/${auditId}`);
      return data;
    },
    enabled: !!auditId,
    refetchInterval: (query) => {
      const status = (query.state.data as Audit | undefined)?.status;
      if (status === 'PENDING' || status === 'IN_PROGRESS') return 3000;
      return false;
    },
  });
}

export function useAuditRealtime(leadId: string) {
  const queryClient = useQueryClient();
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    // Skip realtime if Supabase is not configured — polling handles updates
    if (!leadId || !url || !key) return;

    try {
      const supabase = createClient();
      const channel = supabase
        .channel(`audits:${leadId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'audits',
            filter: `lead_id=eq.${leadId}`,
          },
          () => {
            queryClient.invalidateQueries({ queryKey: ['lead-audits', leadId] });
            queryClient.invalidateQueries({ queryKey: ['lead', leadId] });
          },
        )
        .subscribe();

      channelRef.current = channel;

      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      // Supabase unavailable — polling handles updates
    }
  }, [leadId, queryClient]);
}
