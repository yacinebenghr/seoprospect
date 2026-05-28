'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { KanbanBoard, UpdateStatusDto } from '@seoprospect/shared';

export function useKanban() {
  return useQuery({
    queryKey: ['kanban'],
    queryFn: async (): Promise<KanbanBoard> => {
      const { data } = await api.get('/pipeline/kanban');
      return data;
    },
    refetchOnWindowFocus: true,
  });
}

export function useUpdatePipelineStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpdateStatusDto) => {
      const { data } = await api.patch('/pipeline/status', dto);
      return data;
    },
    onMutate: async (dto) => {
      await queryClient.cancelQueries({ queryKey: ['kanban'] });
      const previous = queryClient.getQueryData<KanbanBoard>(['kanban']);

      queryClient.setQueryData<KanbanBoard>(['kanban'], (old) => {
        if (!old) return old;
        return {
          ...old,
          columns: old.columns.map((col) => {
            if (col.status === dto.status) {
              const movedLead = old.columns
                .flatMap((c) => c.leads)
                .find((l) => l.id === dto.leadId);
              if (movedLead) {
                return {
                  ...col,
                  leads: [...col.leads, { ...movedLead, pipelineStatus: dto.status }],
                };
              }
            }
            return {
              ...col,
              leads: col.leads.filter((l) => l.id !== dto.leadId),
            };
          }),
        };
      });

      return { previous };
    },
    onError: (_err, _dto, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['kanban'], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
    },
  });
}
