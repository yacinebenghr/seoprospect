'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useLead, useUpdateLead } from '@/hooks/useLeads';
import { useRunAudit } from '@/hooks/useAudit';
import api from '@/lib/api';
import { Audit, Message, PipelineEvent } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { LeadForm } from '@/components/leads/LeadForm';
import { ArrowLeft, BarChart2, MessageSquare } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);

  const { data: lead, isLoading } = useLead(id);
  const { mutate: runAudit, isPending: auditPending } = useRunAudit();

  const { data: latestAudit } = useQuery({
    queryKey: ['latest-audit', id],
    queryFn: async (): Promise<Audit | null> => {
      const { data } = await api.get(`/audits`, { params: { leadId: id } }).catch(() => ({ data: null }));
      return data;
    },
    enabled: !!id,
  });

  const { data: timeline } = useQuery({
    queryKey: ['timeline', id],
    queryFn: async (): Promise<PipelineEvent[]> => {
      const { data } = await api.get(`/pipeline/${id}/timeline`);
      return data;
    },
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div>
        <Skeleton className="h-8 w-48 mb-4" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (!lead) return <p>Lead not found</p>;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-2xl font-bold">{lead.companyName}</h1>
        <StatusBadge status={lead.pipelineStatus} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {editing ? (
            <Card>
              <CardHeader>
                <CardTitle>Edit Lead</CardTitle>
              </CardHeader>
              <CardContent>
                <LeadForm lead={lead} onSuccess={() => setEditing(false)} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Lead Details</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Edit</Button>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm">
                {[
                  { label: 'Website', value: lead.website },
                  { label: 'Niche', value: lead.niche },
                  { label: 'City', value: lead.city },
                  { label: 'Country', value: lead.country },
                  { label: 'Contact', value: lead.contactName },
                  { label: 'Email', value: lead.contactEmail },
                  { label: 'Phone', value: lead.phone },
                  { label: 'Score', value: lead.leadScore?.toString() },
                  { label: 'Source', value: lead.source },
                ].map(({ label, value }) =>
                  value ? (
                    <div key={label}>
                      <p className="text-muted-foreground">{label}</p>
                      <p className="font-medium">{value}</p>
                    </div>
                  ) : null,
                )}
              </CardContent>
            </Card>
          )}

          <div className="flex gap-3">
            <Button
              onClick={() => {
                runAudit(
                  { leadId: id },
                  {
                    onSuccess: () => toast({ title: 'Audit queued', description: 'SEO audit is being processed' }),
                    onError: () => toast({ title: 'Error', description: 'Failed to queue audit', variant: 'destructive' }),
                  },
                );
              }}
              disabled={auditPending}
              variant="outline"
            >
              <BarChart2 className="h-4 w-4 mr-2" />
              {auditPending ? 'Queuing...' : 'Run SEO Audit'}
            </Button>
            <Link href={`/leads/${id}/messages`}>
              <Button variant="outline">
                <MessageSquare className="h-4 w-4 mr-2" />
                Generate Message
              </Button>
            </Link>
          </div>
        </div>

        <div className="space-y-4">
          {latestAudit && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm">Latest Audit</CardTitle>
                <Badge variant="outline">{latestAudit.status}</Badge>
              </CardHeader>
              <CardContent>
                {latestAudit.seoScore !== null && (
                  <p className="text-2xl font-bold">{latestAudit.seoScore}<span className="text-sm font-normal text-muted-foreground">/100</span></p>
                )}
                {latestAudit.summary && <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{latestAudit.summary}</p>}
                <Link href={`/leads/${id}/audit`}>
                  <Button variant="link" className="p-0 h-auto text-sm mt-2">View full audit →</Button>
                </Link>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Pipeline Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              {timeline && timeline.length > 0 ? (
                <div className="space-y-2">
                  {timeline.slice(0, 5).map((event) => (
                    <div key={event.id} className="flex items-start gap-2 text-xs">
                      <div className="w-2 h-2 rounded-full bg-primary mt-1 shrink-0" />
                      <div>
                        <p className="font-medium">{event.toStatus.replace('_', ' ')}</p>
                        <p className="text-muted-foreground">{new Date(event.createdAt).toLocaleDateString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No activity yet</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
