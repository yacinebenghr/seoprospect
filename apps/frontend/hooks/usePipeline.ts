'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import api from '@/lib/api';
import { KanbanBoard, UpdateStatusDto } from '@seoprospect/shared';
import { useToast } from '@/components/ui/use-toast';

/** Extrait le message FR renvoyé par le backend, sinon un fallback actionnable. */
function serverMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string | string[] } | undefined)?.message;
    if (Array.isArray(msg)) return msg.join(' ');
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return fallback;
}

const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nouveau',
  AUDIT_READY: 'Audit prêt',
  MESSAGE_READY: 'Message prêt',
  SENT: 'Envoyé',
  FOLLOWUP_1: 'Relance 1',
  FOLLOWUP_2: 'Relance 2',
  REPLIED: 'Répondu',
  CALL_BOOKED: 'Appel réservé',
  PROPOSAL_SENT: 'Proposition envoyée',
  WON: 'Gagné',
  LOST: 'Perdu',
};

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
  const { toast } = useToast();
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
                // En TÊTE de colonne : le serveur trie par updatedAt DESC et le
                // lead vient d'être modifié — l'ajouter en queue le faisait
                // « téléporter » vers le haut au refetch suivant.
                return {
                  ...col,
                  leads: [{ ...movedLead, pipelineStatus: dto.status }, ...col.leads],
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
    onSuccess: (_data, dto) => {
      toast({
        title: '✓ Statut mis à jour',
        description: `Le lead est passé à « ${STATUS_LABELS[dto.status] ?? dto.status} ».`,
      });
    },
    onError: (err, _dto, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['kanban'], context.previous);
      }
      toast({
        title: 'Erreur',
        description: serverMessage(err, 'Impossible de mettre à jour le statut du lead. Réessayez.'),
        variant: 'destructive',
      });
    },
    onSettled: (_data, _err, dto) => {
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      // Also keep the individual lead detail and list in sync
      queryClient.invalidateQueries({ queryKey: ['lead', dto.leadId] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      // Passer un lead à Répondu / Appel / Proposition / Gagné / Perdu annule
      // automatiquement ses relances planifiées côté backend : resynchroniser
      // le centre de relances et le compteur du dashboard.
      if (['REPLIED', 'CALL_BOOKED', 'PROPOSAL_SENT', 'WON', 'LOST'].includes(dto.status)) {
        queryClient.invalidateQueries({ queryKey: ['followups'] });
        queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      }
    },
  });
}
