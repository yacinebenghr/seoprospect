import { PipelineStatus } from '@seoprospect/shared';
import { cn } from '@/lib/utils';

const statusColors: Record<PipelineStatus, string> = {
  [PipelineStatus.NEW]: 'bg-gray-100 text-gray-700',
  [PipelineStatus.AUDIT_READY]: 'bg-blue-100 text-blue-700',
  [PipelineStatus.MESSAGE_READY]: 'bg-purple-100 text-purple-700',
  [PipelineStatus.SENT]: 'bg-yellow-100 text-yellow-700',
  [PipelineStatus.FOLLOWUP_1]: 'bg-orange-100 text-orange-700',
  [PipelineStatus.FOLLOWUP_2]: 'bg-orange-200 text-orange-800',
  [PipelineStatus.REPLIED]: 'bg-green-100 text-green-700',
  [PipelineStatus.CALL_BOOKED]: 'bg-teal-100 text-teal-700',
  [PipelineStatus.PROPOSAL_SENT]: 'bg-indigo-100 text-indigo-700',
  [PipelineStatus.WON]: 'bg-emerald-100 text-emerald-700',
  [PipelineStatus.LOST]: 'bg-red-100 text-red-700',
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const color = statusColors[status as PipelineStatus] ?? 'bg-gray-100 text-gray-700';
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium', color, className)}>
      {status.replace('_', ' ')}
    </span>
  );
}
