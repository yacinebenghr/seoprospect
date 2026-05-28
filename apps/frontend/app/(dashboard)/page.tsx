'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { DashboardMetrics } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Users, BarChart2, Mail, Phone, Trophy, TrendingUp } from 'lucide-react';

function MetricCard({
  title,
  value,
  icon: Icon,
  suffix,
}: {
  title: string;
  value: number | string;
  icon: React.ElementType;
  suffix?: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">
          {value}
          {suffix && <span className="text-sm font-normal text-muted-foreground ml-1">{suffix}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { data: metrics, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async (): Promise<DashboardMetrics> => {
      const { data } = await api.get('/analytics/dashboard');
      return data;
    },
  });

  const { data: followUpsDue } = useQuery({
    queryKey: ['followups-due'],
    queryFn: async () => {
      const { data } = await api.get('/followups', { params: { status: 'SCHEDULED' } });
      return data;
    },
  });

  if (isLoading) {
    return (
      <div>
        <h1 className="text-2xl font-bold mb-6">Dashboard</h1>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Dashboard</h1>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
        <MetricCard title="Total Leads" value={metrics?.totalLeads ?? 0} icon={Users} />
        <MetricCard title="Audits Generated" value={metrics?.auditsGenerated ?? 0} icon={BarChart2} />
        <MetricCard title="Emails Sent" value={metrics?.messagesSent ?? 0} icon={Mail} />
        <MetricCard title="Follow-ups Due" value={metrics?.followUpsDueToday ?? 0} icon={Phone} />
        <MetricCard title="Won" value={metrics?.won ?? 0} icon={Trophy} />
        <MetricCard
          title="Conversion Rate"
          value={metrics?.conversionRate ?? 0}
          icon={TrendingUp}
          suffix="%"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pipeline Overview</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {[
              { label: 'Replied', value: metrics?.replies ?? 0 },
              { label: 'Calls Booked', value: metrics?.callsBooked ?? 0 },
              { label: 'Proposals Sent', value: metrics?.proposalsSent ?? 0 },
              { label: 'Lost', value: metrics?.lost ?? 0 },
            ].map((item) => (
              <div key={item.label} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{item.label}</span>
                <span className="font-medium">{item.value}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Follow-ups Due Today</CardTitle>
          </CardHeader>
          <CardContent>
            {Array.isArray(followUpsDue) && followUpsDue.length === 0 ? (
              <p className="text-sm text-muted-foreground">No follow-ups due today</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {metrics?.followUpsDueToday ?? 0} follow-up(s) pending
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
