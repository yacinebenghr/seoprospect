'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Audit, AuditIssue, QuickWin } from '@seoprospect/shared';
import { useAuditRealtime } from '@/hooks/useAudit';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ScoreGauge } from '@/components/shared/ScoreGauge';
import { AlertCircle, CheckCircle, Info, Zap } from 'lucide-react';

const severityIcon = {
  critical: <AlertCircle className="h-4 w-4 text-red-500" />,
  warning: <AlertCircle className="h-4 w-4 text-yellow-500" />,
  info: <Info className="h-4 w-4 text-blue-500" />,
};

const impactColor = {
  high: 'bg-red-100 text-red-700',
  medium: 'bg-yellow-100 text-yellow-700',
  low: 'bg-green-100 text-green-700',
};

export default function AuditPage() {
  const { id } = useParams<{ id: string }>();
  useAuditRealtime(id);

  const { data: audit, isLoading } = useQuery({
    queryKey: ['lead-audit', id],
    queryFn: async (): Promise<Audit | null> => {
      const { data } = await api.get(`/audits`, { params: { leadId: id } }).catch(() => ({ data: null }));
      return data;
    },
    enabled: !!id,
    refetchInterval: (query) => {
      const status = (query.state.data as Audit | null)?.status;
      if (status === 'PENDING' || status === 'IN_PROGRESS') return 3000;
      return false;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-48 md:col-span-2" />
        </div>
      </div>
    );
  }

  if (!audit) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-muted-foreground">No audit found. Run an SEO audit from the lead detail page.</p>
        </CardContent>
      </Card>
    );
  }

  if (audit.status === 'PENDING' || audit.status === 'IN_PROGRESS') {
    return (
      <Card>
        <CardContent className="py-12 text-center space-y-3">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto" />
          <p className="text-muted-foreground">SEO audit in progress...</p>
        </CardContent>
      </Card>
    );
  }

  const issuesBySeverity = {
    critical: (audit.issues ?? []).filter((i) => i.severity === 'critical'),
    warning: (audit.issues ?? []).filter((i) => i.severity === 'warning'),
    info: (audit.issues ?? []).filter((i) => i.severity === 'info'),
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">SEO Audit Report</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">SEO Score</CardTitle>
          </CardHeader>
          <CardContent className="flex justify-center">
            <ScoreGauge score={audit.seoScore ?? 0} />
          </CardContent>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed">{audit.summary ?? 'No summary available.'}</p>
          </CardContent>
        </Card>
      </div>

      {audit.salesAngle && (
        <Card className="border-blue-200 bg-blue-50">
          <CardHeader>
            <CardTitle className="text-sm text-blue-700">Sales Angle</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-blue-800">{audit.salesAngle}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <Zap className="h-4 w-4" /> Quick Wins
          </CardTitle>
        </CardHeader>
        <CardContent>
          {(audit.quickWins ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No quick wins identified.</p>
          ) : (
            <div className="space-y-3">
              {(audit.quickWins ?? []).map((qw: QuickWin, i) => (
                <div key={i} className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg">
                  <CheckCircle className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <p className="text-sm font-medium">{qw.title}</p>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${impactColor[qw.impact]}`}>
                        {qw.impact} impact
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{qw.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {(['critical', 'warning', 'info'] as const).map((severity) => (
        issuesBySeverity[severity].length > 0 && (
          <Card key={severity}>
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                {severityIcon[severity]}
                {severity.charAt(0).toUpperCase() + severity.slice(1)} Issues ({issuesBySeverity[severity].length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {issuesBySeverity[severity].map((issue: AuditIssue, i) => (
                  <div key={i} className="border rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant="outline" className="text-xs">{issue.category}</Badge>
                      <p className="text-sm font-medium">{issue.title}</p>
                    </div>
                    <p className="text-xs text-muted-foreground">{issue.description}</p>
                    {issue.recommendation && (
                      <p className="text-xs text-primary mt-1">→ {issue.recommendation}</p>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )
      ))}
    </div>
  );
}
