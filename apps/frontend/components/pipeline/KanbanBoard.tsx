'use client';

import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KanbanBoard as KanbanBoardType, Lead, PipelineStatus } from '@seoprospect/shared';
import { useUpdatePipelineStatus } from '@/hooks/usePipeline';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Mail, MailX, Clock, ArrowRight, XCircle } from 'lucide-react';

/** Maps each pipeline stage to the next logical stage for the quick-advance button */
const NEXT_STAGE: Partial<Record<string, string>> = {
  NEW: 'AUDIT_READY',
  AUDIT_READY: 'MESSAGE_READY',
  MESSAGE_READY: 'SENT',
  SENT: 'FOLLOWUP_1',
  FOLLOWUP_1: 'FOLLOWUP_2',
  FOLLOWUP_2: 'REPLIED',
  REPLIED: 'CALL_BOOKED',
  CALL_BOOKED: 'PROPOSAL_SENT',
  PROPOSAL_SENT: 'WON',
  // WON and LOST have no next stage
};

const NEXT_STAGE_LABELS: Partial<Record<string, string>> = {
  NEW: 'Audit prêt',
  AUDIT_READY: 'Message prêt',
  MESSAGE_READY: 'Envoyé',
  SENT: 'Relance 1',
  FOLLOWUP_1: 'Relance 2',
  FOLLOWUP_2: 'Répondu',
  REPLIED: 'Appel réservé',
  CALL_BOOKED: 'Proposition',
  PROPOSAL_SENT: 'Gagné ✓',
};

/** Return how many days ago a date was (0 = today) */
function daysSince(dateStr: string): number {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86_400_000);
}

interface PhaseGroup {
  label: string;
  color: string;
  borderColor: string;
  statuses: string[];
}

const PHASE_GROUPS: PhaseGroup[] = [
  {
    label: 'Prospection',
    color: 'text-blue-600',
    borderColor: 'border-blue-200',
    statuses: ['NEW', 'AUDIT_READY', 'MESSAGE_READY'],
  },
  {
    label: 'Engagement',
    color: 'text-violet-600',
    borderColor: 'border-violet-200',
    statuses: ['SENT', 'FOLLOWUP_1', 'FOLLOWUP_2'],
  },
  {
    label: 'Négociation',
    color: 'text-orange-600',
    borderColor: 'border-orange-200',
    statuses: ['REPLIED', 'CALL_BOOKED', 'PROPOSAL_SENT'],
  },
  // Gagnés et Perdus séparés — mêmes groupes que les chips de synthèse de la
  // page Pipeline (l'ancien groupe « Conclusion » mélangeait un succès et un
  // échec sous un en-tête vert, et ne correspondait à aucun chip).
  {
    label: 'Gagnés',
    color: 'text-green-600',
    borderColor: 'border-green-200',
    statuses: ['WON'],
  },
  {
    label: 'Perdus',
    color: 'text-gray-500',
    borderColor: 'border-gray-200',
    statuses: ['LOST'],
  },
];

interface KanbanCardProps {
  lead: Lead;
  isDragging?: boolean;
  onNavigate?: (id: string) => void;
  onAdvance?: (leadId: string, nextStatus: string) => void;
  onMarkLost?: (leadId: string) => void;
}

function KanbanCard({ lead, isDragging, onNavigate, onAdvance, onMarkLost }: KanbanCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: lead.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  // Score 0 means never audited — show neutral, not red
  const scoreColor =
    lead.leadScore === 0
      ? 'text-muted-foreground'
      : lead.leadScore >= 70
      ? 'text-green-600'
      : lead.leadScore >= 40
      ? 'text-yellow-600'
      : 'text-red-600';

  const hasEmail = !!lead.contactEmail;
  const staledays = daysSince(lead.updatedAt);
  // A lead is "stale" if it hasn't moved in 14+ days; "very stale" at 30+ days
  const isStale = staledays >= 14;
  const isVeryStale = staledays >= 30;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`bg-white border rounded-lg p-3 cursor-grab active:cursor-grabbing shadow-sm hover:shadow-md transition-shadow group ${
        isVeryStale ? 'border-red-200' : isStale ? 'border-orange-200' : ''
      }`}
      onClick={(e) => {
        e.stopPropagation();
        onNavigate?.(lead.id);
      }}
      // Les attributs dnd-kit rendent la carte focusable (role="button",
      // tabIndex 0) mais sans KeyboardSensor, Entrée/Espace ne faisaient
      // RIEN au clavier. Au minimum, ouvrir la fiche lead.
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNavigate?.(lead.id);
        }
      }}
      aria-label={`Ouvrir la fiche de ${lead.companyName}`}
    >
      <p className="text-sm font-medium truncate group-hover:text-violet-700 transition-colors">
        {lead.companyName}
      </p>
      <p className="text-xs text-muted-foreground truncate mt-0.5">
        {lead.website.replace(/^https?:\/\//, '')}
      </p>
      {lead.niche && (
        <p className="text-[10px] text-muted-foreground/60 truncate mt-0.5">{lead.niche}</p>
      )}
      <div className="flex items-center justify-between mt-2">
        <span className={`text-xs font-medium ${scoreColor}`}>
          {lead.leadScore > 0 ? `Score ${lead.leadScore}` : 'Non audité'}
        </span>
        <div className="flex items-center gap-1.5">
          {isStale && (
            <span
              className={`flex items-center gap-0.5 text-[10px] font-medium ${isVeryStale ? 'text-red-500' : 'text-orange-500'}`}
              title={`Inactif depuis ${staledays} jours — relancez ce lead`}
            >
              <Clock className="h-2.5 w-2.5" />
              {staledays}j
            </span>
          )}
          <span
            className={`flex items-center gap-0.5 text-[10px] ${hasEmail ? 'text-green-600' : 'text-amber-500'}`}
            title={hasEmail ? `Email: ${lead.contactEmail}` : 'Email de contact manquant'}
          >
            {hasEmail
              ? <Mail className="h-3 w-3" />
              : <MailX className="h-3 w-3" />
            }
          </span>
        </div>
      </div>
      {/* Quick actions row — hover-reveal on desktop pour garder les cartes
          épurées ; toujours visible sur mobile/tablette (pas de hover au
          toucher : en opacity-0 permanent, avancer un lead ou le marquer perdu
          était impossible sur téléphone). Focus clavier → visible aussi.
          Masquée dans le fantôme du DragOverlay (isDragging) : des boutons
          non cliquables qui suivent le curseur ne sont que du bruit visuel. */}
      {!isDragging && (NEXT_STAGE[lead.pipelineStatus] || (lead.pipelineStatus !== 'WON' && lead.pipelineStatus !== 'LOST')) && (
        <div className="mt-2 flex gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-all">
          {NEXT_STAGE[lead.pipelineStatus] && onAdvance && (
            <button
              className="flex-1 flex items-center justify-center gap-1 text-[10px] text-muted-foreground hover:text-violet-700 hover:bg-violet-50 rounded py-0.5 border border-transparent hover:border-violet-200 transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                onAdvance(lead.id, NEXT_STAGE[lead.pipelineStatus]!);
              }}
              title={`Passer à : ${NEXT_STAGE_LABELS[lead.pipelineStatus]}`}
            >
              <ArrowRight className="h-2.5 w-2.5" />
              {NEXT_STAGE_LABELS[lead.pipelineStatus]}
            </button>
          )}
          {lead.pipelineStatus !== 'WON' && lead.pipelineStatus !== 'LOST' && onMarkLost && (
            <button
              className="flex items-center justify-center gap-0.5 text-[10px] text-muted-foreground hover:text-red-600 hover:bg-red-50 rounded px-1.5 py-0.5 border border-transparent hover:border-red-200 transition-colors shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                onMarkLost(lead.id);
              }}
              title="Marquer comme perdu"
            >
              <XCircle className="h-2.5 w-2.5" />
              Perdu
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface KanbanColumnProps {
  status: PipelineStatus;
  leads: Lead[];
  onNavigate: (id: string) => void;
  onAdvance: (leadId: string, nextStatus: string) => void;
  onMarkLost: (leadId: string) => void;
}

function KanbanColumn({ status, leads, onNavigate, onAdvance, onMarkLost }: KanbanColumnProps) {
  // Register the column itself as a droppable target so cards can be dropped
  // into empty columns (when there are no card-droppables to land on).
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <div className="shrink-0 w-52">
      <div className="flex items-center justify-between mb-2 px-1">
        <StatusBadge status={status} />
        <span className="text-xs text-muted-foreground font-medium">{leads.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={`rounded-lg p-2 min-h-[160px] space-y-2 transition-colors ${
          isOver ? 'bg-violet-50 ring-2 ring-violet-300 ring-inset' : 'bg-gray-50'
        }`}
      >
        <SortableContext items={leads.map((l) => l.id)} strategy={verticalListSortingStrategy}>
          {leads.map((lead) => (
            <KanbanCard key={lead.id} lead={lead} onNavigate={onNavigate} onAdvance={onAdvance} onMarkLost={onMarkLost} />
          ))}
        </SortableContext>
        {leads.length === 0 && (
          <div className="flex items-center justify-center h-24">
            <p className={`text-xs select-none transition-colors ${isOver ? 'text-violet-400' : 'text-muted-foreground/40'}`}>
              {isOver ? 'Déposer ici' : 'Vide'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

interface KanbanBoardProps {
  board: KanbanBoardType;
}

export function KanbanBoard({ board }: KanbanBoardProps) {
  const { mutate: updateStatus } = useUpdatePipelineStatus();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingLostLeadId, setPendingLostLeadId] = useState<string | null>(null);
  const router = useRouter();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
  );

  const activeLead = activeId
    ? board.columns.flatMap((c) => c.leads).find((l) => l.id === activeId)
    : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;

    // `over.id` is either a column status (from useDroppable) or a card id (from useSortable).
    const overColumn = board.columns.find(
      (col) => col.status === over.id || col.leads.some((l) => l.id === over.id),
    );

    if (!overColumn) return;

    // Find which column the dragged card currently belongs to
    const activeColumn = board.columns.find((col) => col.leads.some((l) => l.id === active.id));

    // Only update if moving to a different column
    if (overColumn.status !== activeColumn?.status) {
      if (overColumn.status === PipelineStatus.LOST) {
        // Marquer perdu annule automatiquement les relances planifiées du lead —
        // le bouton d'action rapide "Perdu" demande confirmation avant ça (voir
        // plus bas), mais déposer directement une carte sur la colonne Perdu
        // appelait updateStatus() sans jamais rien demander : une action aussi
        // destructive ne doit pas dépendre du chemin utilisé pour y arriver.
        // La carte "rebondit" à sa position d'origine tant que ce n'est pas
        // confirmé, exactement comme un rollback d'erreur de mutation.
        setPendingLostLeadId(active.id as string);
      } else {
        updateStatus({ leadId: active.id as string, status: overColumn.status });
      }
    }
  };

  const handleNavigate = (id: string) => {
    router.push(`/leads/${id}`);
  };

  const handleAdvance = (leadId: string, nextStatus: string) => {
    updateStatus({ leadId, status: nextStatus as PipelineStatus });
  };

  const handleMarkLost = (leadId: string) => {
    setPendingLostLeadId(leadId);
  };

  const confirmMarkLost = () => {
    if (pendingLostLeadId) {
      updateStatus({ leadId: pendingLostLeadId, status: PipelineStatus.LOST });
      setPendingLostLeadId(null);
    }
  };

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-6 min-w-max">
          {PHASE_GROUPS.map((phase, phaseIdx) => {
            const columns = board.columns.filter((col) =>
              phase.statuses.includes(col.status),
            );
            if (columns.length === 0) return null;
            return (
              <div key={phase.label} className="flex gap-3">
                {/* Phase separator (not before first) */}
                {phaseIdx > 0 && (
                  <div className="flex flex-col items-center justify-start pt-6 select-none">
                    <div className="w-px h-full bg-gray-200 mx-1" />
                  </div>
                )}
                <div>
                  {/* Phase header */}
                  <div className={`flex items-center gap-1.5 mb-3 pb-1.5 border-b ${phase.borderColor}`}>
                    <span className={`text-xs font-semibold uppercase tracking-wider ${phase.color}`}>
                      {phase.label}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      ({columns.reduce((sum, col) => sum + col.leads.length, 0)})
                    </span>
                  </div>
                  {/* Columns in this phase */}
                  <div className="flex gap-3">
                    {columns.map((column) => (
                      <KanbanColumn
                        key={column.status}
                        status={column.status}
                        leads={column.leads}
                        onNavigate={handleNavigate}
                        onAdvance={handleAdvance}
                        onMarkLost={handleMarkLost}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <DragOverlay>
        {activeLead && <KanbanCard lead={activeLead} isDragging />}
      </DragOverlay>

      <AlertDialog open={!!pendingLostLeadId} onOpenChange={(o) => { if (!o) setPendingLostLeadId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marquer ce lead comme perdu ?</AlertDialogTitle>
            <AlertDialogDescription>
              Ce lead sera déplacé dans la colonne &ldquo;Perdu&rdquo; et ses relances
              planifiées seront annulées automatiquement.
              Vous pourrez le réactiver depuis sa fiche lead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={confirmMarkLost}>
              Marquer comme perdu
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  );
}
