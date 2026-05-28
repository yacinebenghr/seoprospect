'use client';

import { useEffect } from 'react';
import { useKanban } from '@/hooks/usePipeline';
import { KanbanBoard } from '@/components/pipeline/KanbanBoard';
import { Skeleton } from '@/components/ui/skeleton';
import { useQueryClient } from '@tanstack/react-query';

export default function PipelinePage() {
  const { data: kanban, isLoading } = useKanban();
  const queryClient = useQueryClient();

  useEffect(() => {
    const handleVisibility = () => {
      if (!document.hidden) {
        queryClient.invalidateQueries({ queryKey: ['kanban'] });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [queryClient]);

  if (isLoading) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Pipeline</h1>
        <div className="flex gap-4 overflow-x-auto pb-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-96 w-64 shrink-0" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Pipeline Kanban</h1>
      {kanban && <KanbanBoard board={kanban} />}
    </div>
  );
}
