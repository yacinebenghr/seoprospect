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
    if (!leadId) return;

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
          queryClient.invalidateQueries({ queryKey: ['audit-detail'] });
          queryClient.invalidateQueries({ queryKey: ['lead', leadId] });
        },
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
    };
  }, [leadId, queryClient]);
}
