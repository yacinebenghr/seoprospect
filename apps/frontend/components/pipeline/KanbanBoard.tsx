'use client';

import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState } from 'react';
import { KanbanBoard as KanbanBoardType, Lead, PipelineStatus } from '@seoprospect/shared';
import { useUpdatePipelineStatus } from '@/hooks/usePipeline';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Card, CardContent } from '@/components/ui/card';

interface KanbanCardProps {
  lead: Lead;
  isDragging?: boolean;
}

function KanbanCard({ lead, isDragging }: KanbanCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: lead.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className="bg-white border rounded-lg p-3 cursor-grab active:cursor-grabbing shadow-sm hover:shadow-md transition-shadow"
    >
      <p className="text-sm font-medium truncate">{lead.companyName}</p>
      <p className="text-xs text-muted-foreground truncate mt-0.5">
        {lead.website.replace(/^https?:\/\//, '')}
      </p>
      <div className="flex items-center justify-between mt-2">
        <span
          className={`text-xs font-medium ${
            lead.leadScore >= 70 ? 'text-green-600' : lead.leadScore >= 40 ? 'text-yellow-600' : 'text-red-600'
          }`}
        >
          Score: {lead.leadScore}
        </span>
      </div>
    </div>
  );
}

interface KanbanColumnProps {
  status: PipelineStatus;
  leads: Lead[];
}

function KanbanColumn({ status, leads }: KanbanColumnProps) {
  return (
    <div className="shrink-0 w-56">
      <div className="flex items-center justify-between mb-2">
        <StatusBadge status={status} />
        <span className="text-xs text-muted-foreground">{leads.length}</span>
      </div>
      <div className="bg-gray-50 rounded-lg p-2 min-h-[200px] space-y-2">
        <SortableContext items={leads.map((l) => l.id)} strategy={verticalListSortingStrategy}>
          {leads.map((lead) => (
            <KanbanCard key={lead.id} lead={lead} />
          ))}
        </SortableContext>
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
    if (!over || active.id === over.id) return;

    const overColumn = board.columns.find(
      (col) => col.status === over.id || col.leads.some((l) => l.id === over.id),
    );

    if (overColumn) {
      updateStatus({ leadId: active.id as string, status: overColumn.status });
    }
  };

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {board.columns.map((column) => (
          <KanbanColumn key={column.status} status={column.status} leads={column.leads} />
        ))}
      </div>
      <DragOverlay>
        {activeLead && <KanbanCard lead={activeLead} isDragging />}
      </DragOverlay>
    </DndContext>
  );
}
