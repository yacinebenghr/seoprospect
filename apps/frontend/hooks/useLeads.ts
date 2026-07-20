'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Lead, CreateLeadDto, UpdateLeadDto, LeadFilter, PagedResponse } from '@seoprospect/shared';

export function useLeads(filter?: LeadFilter) {
  return useQuery({
    queryKey: ['leads', filter],
    queryFn: async (): Promise<PagedResponse<Lead>> => {
      const { data } = await api.get('/leads', { params: filter });
      return data;
    },
  });
}

export function useLead(id: string) {
  return useQuery({
    queryKey: ['lead', id],
    queryFn: async (): Promise<Lead> => {
      const { data } = await api.get(`/leads/${id}`);
      return data;
    },
    enabled: !!id,
  });
}

export function useCreateLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateLeadDto): Promise<Lead> => {
      const { data } = await api.post('/leads', dto);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      // A new lead appears in the Kanban "Nouveau" column
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
    },
  });
}

export function useUpdateLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: string; dto: UpdateLeadDto }): Promise<Lead> => {
      const { data } = await api.patch(`/leads/${id}`, dto);
      return data;
    },
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['lead', id] });
      // Company name / email shown on Kanban cards may have changed
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
    },
  });
}

export function useDeleteLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      await api.delete(`/leads/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      // Deleting a lead cascades to its audits, messages and follow-ups:
      // keep the Kanban and the follow-up centre + dashboard counter in sync.
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
    },
  });
}
