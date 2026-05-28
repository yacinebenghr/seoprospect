'use client';

import { Lead } from '@seoprospect/shared';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface LeadTableProps {
  leads: Lead[];
  isLoading: boolean;
  onRowClick: (id: string) => void;
}

export function LeadTable({ leads, isLoading, onRowClick }: LeadTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="border rounded-lg overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Company</TableHead>
            <TableHead>Website</TableHead>
            <TableHead>Niche</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Score</TableHead>
            <TableHead>Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                No leads found
              </TableCell>
            </TableRow>
          ) : (
            leads.map((lead) => (
              <TableRow
                key={lead.id}
                className="cursor-pointer hover:bg-muted/50"
                onClick={() => onRowClick(lead.id)}
              >
                <TableCell className="font-medium">{lead.companyName}</TableCell>
                <TableCell>
                  <a
                    href={lead.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline text-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {lead.website.replace(/^https?:\/\//, '')}
                  </a>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{lead.niche ?? '—'}</TableCell>
                <TableCell>
                  <StatusBadge status={lead.pipelineStatus} />
                </TableCell>
                <TableCell>
                  <span className={`text-sm font-medium ${lead.leadScore >= 70 ? 'text-green-600' : lead.leadScore >= 40 ? 'text-yellow-600' : 'text-red-600'}`}>
                    {lead.leadScore}
                  </span>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {new Date(lead.createdAt).toLocaleDateString()}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
