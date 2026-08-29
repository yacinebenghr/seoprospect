'use client';

import { useEffect } from 'react';
import { useKanban } from '@/hooks/usePipeline';
import { KanbanBoard } from '@/components/pipeline/KanbanBoard';
import { Skeleton } from '@/components/ui/skeleton';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Columns, AlertCircle, RefreshCw, Compass, Plus, Info } from 'lucide-react';
import Link from 'next/link';

const PHASE_GROUPS = [
  {
    label: 'Prospection',
    color: 'bg-blue-50 border-blue-200 text-blue-700',
    dot: 'bg-blue-400',
    statuses: ['NEW', 'AUDIT_READY', 'MESSAGE_READY'],
  },
  {
    label: 'Engagement',
    color: 'bg-violet-50 border-violet-200 text-violet-700',
    dot: 'bg-violet-400',
    statuses: ['SENT', 'FOLLOWUP_1', 'FOLLOWUP_2'],
  },
  {
    label: 'Négociation',
    color: 'bg-orange-50 border-orange-200 text-orange-700',
    dot: 'bg-orange-400',
    statuses: ['REPLIED', 'CALL_BOOKED', 'PROPOSAL_SENT'],
  },
  {
    label: 'Gagnés',
    color: 'bg-green-50 border-green-200 text-green-700',
    dot: 'bg-green-400',
    statuses: ['WON'],
  },
  {
    label: 'Perdus',
    color: 'bg-gray-50 border-gray-200 text-gray-500',
    dot: 'bg-gray-400',
    statuses: ['LOST'],
  },
];

export default function PipelinePage() {
  const { data: kanban, isLoading, isError } = useKanban();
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

  const totalLeads = kanban?.columns.reduce((sum, col) => sum + col.leads.length, 0) ?? 0;

  if (isLoading) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-2">Pipeline</h1>
        <div className="flex gap-4 overflow-x-auto pb-4 mt-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-96 w-64 shrink-0" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Pipeline</h1>
        <Card>
          <CardContent className="py-16 text-center space-y-4">
            <AlertCircle className="h-10 w-10 text-red-400 mx-auto" />
            <div>
              <p className="font-semibold text-gray-700">Impossible de charger le pipeline</p>
              <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['kanban'] })}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              Réessayer
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (totalLeads === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Pipeline</h1>
        <Card>
          <CardContent className="py-16 text-center space-y-3">
            <Columns className="h-10 w-10 text-muted-foreground mx-auto opacity-30" />
            <div>
              <p className="font-semibold text-gray-700">Pipeline vide</p>
              <p className="text-sm text-muted-foreground mt-1">
                Ajoutez des leads et lancez des audits pour les voir apparaître ici.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <Link href="/discover">
                <Button size="sm">
                  <Compass className="h-3.5 w-3.5 mr-1.5" />
                  Découvrir des prospects
                </Button>
              </Link>
              <Link href="/leads">
                <Button size="sm" variant="outline">
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                  Ajouter un lead
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Build phase summaries
  const phaseSummaries = PHASE_GROUPS.map((phase) => {
    const count = kanban?.columns
      .filter((col) => phase.statuses.includes(col.status))
      .reduce((sum, col) => sum + col.leads.length, 0) ?? 0;
    return { ...phase, count };
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold">Pipeline Kanban</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{totalLeads} lead{totalLeads > 1 ? 's' : ''} dans le pipeline</p>
        </div>
      </div>

      {/* Phase overview */}
      <div className="flex gap-3 mb-6 overflow-x-auto pb-1">
        {phaseSummaries.map((phase) => (
          <div
            key={phase.label}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium whitespace-nowrap ${phase.color}`}
          >
            <div className={`w-2 h-2 rounded-full ${phase.dot}`} />
            {phase.label}
            <span className="font-bold">{phase.count}</span>
          </div>
        ))}
      </div>

      {/* Le board ne charge que les leads les plus récemment modifiés
          (voir PipelineService.getKanban) — au-delà d'un certain volume
          (surtout des WON/LOST clos de longue date), certains leads inactifs
          depuis longtemps peuvent ne pas apparaître ici. */}
      {kanban?.truncated && (
        <div className="flex items-start gap-2 mb-4 px-3 py-2.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
          <Info className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Seuls les {totalLeads} leads les plus récemment actifs sont affichés sur{' '}
            {kanban.totalLeadsCount} au total. Pour retrouver un lead plus ancien (souvent gagné/perdu
            de longue date), utilisez la{' '}
            <Link href="/leads" className="underline font-medium">
              liste des leads
            </Link>.
          </span>
        </div>
      )}

      {kanban && <KanbanBoard board={kanban} />}
    </div>
  );
}
