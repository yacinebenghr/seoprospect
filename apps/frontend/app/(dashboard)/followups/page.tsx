'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/use-toast';
import { Send, X } from 'lucide-react';

interface FollowUp {
  id: string;
  leadId: string;
  type: string;
  scheduledAt: string;
  status: string;
  lead?: { companyName: string };
}

function groupByDate(followUps: FollowUp[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 7);

  const groups: Record<string, FollowUp[]> = { Today: [], 'This Week': [], Later: [] };

  for (const fu of followUps) {
    const date = new Date(fu.scheduledAt);
    date.setHours(0, 0, 0, 0);
    if (date <= today) {
      groups['Today'].push(fu);
    } else if (date <= nextWeek) {
      groups['This Week'].push(fu);
    } else {
      groups['Later'].push(fu);
    }
  }

  return groups;
}

export default function FollowUpsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: followUps, isLoading } = useQuery({
    queryKey: ['followups'],
    queryFn: async (): Promise<FollowUp[]> => {
      const { data } = await api.get('/followups', { params: { status: 'SCHEDULED' } });
      return data;
    },
  });

  const { mutate: cancel } = useMutation({
    mutationFn: (id: string) => api.patch(`/followups/${id}/cancel`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      toast({ title: 'Follow-up cancelled' });
    },
  });

  const { mutate: sendNow } = useMutation({
    mutationFn: (id: string) => api.post(`/followups/${id}/send-now`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      toast({ title: 'Follow-up sent' });
    },
  });

  if (isLoading) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Follow-ups</h1>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-20 mb-3" />
        ))}
      </div>
    );
  }

  const groups = groupByDate(followUps ?? []);

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Follow-up Center</h1>
      {Object.entries(groups).map(([group, items]) =>
        items.length > 0 ? (
          <div key={group} className="mb-6">
            <h2 className="text-sm font-semibold text-muted-foreground mb-3 uppercase tracking-wide">{group}</h2>
            <div className="space-y-2">
              {items.map((fu) => (
                <Card key={fu.id}>
                  <CardContent className="flex items-center justify-between py-3 px-4">
                    <div className="flex items-center gap-3">
                      <div>
                        <p className="text-sm font-medium">{fu.lead?.companyName ?? fu.leadId}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <Badge variant="outline" className="text-xs">{fu.type.replace('_', ' ')}</Badge>
                          <span className="text-xs text-muted-foreground">
                            {new Date(fu.scheduledAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => sendNow(fu.id)}
                      >
                        <Send className="h-3.5 w-3.5 mr-1" />
                        Send Now
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => cancel(fu.id)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ) : null,
      )}
      {(followUps ?? []).length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground">No scheduled follow-ups</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
