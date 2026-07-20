'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { AuditIssue, QuickWin } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScoreGauge } from '@/components/shared/ScoreGauge';
import { AlertCircle, CheckCircle, Info, Zap, Globe, Shield, Printer, RefreshCw } from 'lucide-react';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Un site stocké sans protocole donnerait un lien relatif cassé. */
const externalUrl = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

const severityIcon = {
  critical: <AlertCircle className="h-4 w-4 text-red-500" />,
  warning:  <AlertCircle className="h-4 w-4 text-yellow-500" />,
  info:     <Info className="h-4 w-4 text-blue-500" />,
};

const severityBg = {
  critical: 'border-red-100 bg-red-50/30',
  warning:  'border-yellow-100 bg-yellow-50/30',
  info:     'border-blue-100 bg-blue-50/30',
};

const impactColor = {
  high:   'bg-red-100 text-red-700',
  medium: 'bg-yellow-100 text-yellow-700',
  low:    'bg-green-100 text-green-700',
};

const effortColor = {
  easy:     'bg-green-50 text-green-700',
  moderate: 'bg-yellow-50 text-yellow-700',
  hard:     'bg-red-50 text-red-700',
};

/** Miroir de `PublicAuditReport` côté backend — liste blanche du rapport public. */
interface PublicAudit {
  id: string;
  seoScore: number | null;
  summary: string | null;
  issues: AuditIssue[];
  quickWins: QuickWin[];
  generatedAt: string | null;
  createdAt: string;
  companyName: string;
  website: string;
}

export default function PublicAuditPage() {
  const { token } = useParams<{ token: string }>();

  const { data: audit, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ['public-audit', token],
    queryFn: async (): Promise<PublicAudit> => {
      // Public endpoint — no auth token needed
      const { data } = await axios.get(`${BACKEND_URL}/audits/public/${token}`);
      return data;
    },
    enabled: !!token,
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Zap className="h-8 w-8 text-violet-600 animate-pulse mx-auto mb-3" />
          <p className="text-gray-600">Chargement du rapport…</p>
        </div>
      </div>
    );
  }

  if (error || !audit) {
    // Ne pas dire "lien invalide" au prospect sur une simple coupure réseau :
    // seul un vrai 404 (token révoqué/inexistant) mérite ce message.
    const isNotFound = axios.isAxiosError(error) && error.response?.status === 404;
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <AlertCircle className="h-10 w-10 text-red-400 mx-auto mb-4" />
          {isNotFound ? (
            <>
              <h1 className="text-xl font-bold text-gray-900 mb-2">Rapport introuvable</h1>
              <p className="text-gray-500 text-sm">
                Ce lien de partage est invalide ou a expiré. Contactez l'agence qui vous l'a envoyé.
              </p>
            </>
          ) : (
            <>
              <h1 className="text-xl font-bold text-gray-900 mb-2">Impossible de charger le rapport</h1>
              <p className="text-gray-500 text-sm mb-4">
                Vérifiez votre connexion internet et réessayez.
              </p>
              <Button variant="outline" size="sm" disabled={isRefetching} onClick={() => refetch()}>
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isRefetching ? 'animate-spin' : ''}`} />
                {isRefetching ? 'Chargement…' : 'Réessayer'}
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  const issuesBySeverity = {
    critical: (audit.issues ?? []).filter((i) => i.severity === 'critical'),
    warning:  (audit.issues ?? []).filter((i) => i.severity === 'warning'),
    info:     (audit.issues ?? []).filter((i) => i.severity === 'info'),
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50/30 print:bg-white print:bg-none">
      {/* Header */}
      <div className="bg-white border-b">
        <div className="max-w-4xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
              <Zap className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Rapport SEO par</p>
              <p className="text-sm font-bold text-gray-900">SEOProspect</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Généré le</p>
            <p className="text-sm font-medium text-gray-700">
              {new Date(audit.generatedAt ?? audit.createdAt).toLocaleDateString('fr-FR', {
                day: 'numeric', month: 'long', year: 'numeric',
              })}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        {/* Company info */}
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-black text-gray-900 mb-1">{audit.companyName}</h1>
            <a
              href={externalUrl(audit.website)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-blue-600 hover:underline flex items-center gap-1 print:text-gray-700"
            >
              <Globe className="h-3.5 w-3.5" />
              {audit.website.replace(/^https?:\/\//, '')}
            </a>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs text-violet-700 border-violet-200 bg-violet-50">
              <Shield className="h-3 w-3 mr-1" />
              Rapport confidentiel
            </Badge>
            <Button variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Imprimer / PDF
            </Button>
          </div>
        </div>

        {/* Score + Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card className="md:col-span-1 print:shadow-none print:break-inside-avoid">
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">Score SEO Global</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3">
              {audit.seoScore !== null ? (
                <>
                  <ScoreGauge score={audit.seoScore} />
                  <p className="text-xs text-center text-muted-foreground">
                    {audit.seoScore < 50
                      ? '🔴 Problèmes critiques à corriger en priorité'
                      : audit.seoScore < 70
                      ? '🟡 Des améliorations importantes sont nécessaires'
                      : '🟢 Bonne base — des optimisations restent possibles'}
                  </p>
                </>
              ) : (
                <div className="text-center py-4">
                  <p className="text-3xl font-black text-muted-foreground">—</p>
                  <p className="text-xs text-muted-foreground mt-1">Score non disponible</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="md:col-span-2 print:shadow-none print:break-inside-avoid">
            <CardHeader>
              <CardTitle className="text-sm text-muted-foreground">Analyse</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-relaxed text-gray-700">{audit.summary ?? 'Aucun résumé disponible.'}</p>
              <div className="flex flex-wrap gap-x-5 gap-y-3 pt-3 border-t text-center">
                <div>
                  <p className="text-2xl font-black text-red-600">{issuesBySeverity.critical.length}</p>
                  <p className="text-xs text-muted-foreground">Critiques</p>
                </div>
                <div>
                  <p className="text-2xl font-black text-yellow-600">{issuesBySeverity.warning.length}</p>
                  <p className="text-xs text-muted-foreground">Avertissements</p>
                </div>
                <div>
                  <p className="text-2xl font-black text-blue-600">{issuesBySeverity.info.length}</p>
                  <p className="text-xs text-muted-foreground">Infos</p>
                </div>
                <div>
                  <p className="text-2xl font-black text-green-600">{(audit.quickWins ?? []).length}</p>
                  <p className="text-xs text-muted-foreground">Quick wins</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Quick wins */}
        {(audit.quickWins ?? []).length > 0 && (
          <Card className="print:shadow-none">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                Quick Wins — actions à fort impact, faible effort
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[...(audit.quickWins ?? [])].sort((a, b) => {
                  const order = { high: 0, medium: 1, low: 2 };
                  return (order[a.impact] ?? 1) - (order[b.impact] ?? 1);
                }).map((qw: QuickWin, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 bg-gray-50 border rounded-lg print:break-inside-avoid">
                    <CheckCircle className="h-4 w-4 text-green-500 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="text-sm font-medium">{qw.title}</p>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${impactColor[qw.impact] ?? impactColor.medium}`}>
                          {qw.impact === 'high' ? '↑ Haut impact' : qw.impact === 'medium' ? '→ Moyen' : '↓ Faible'}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${effortColor[qw.effort] ?? effortColor.moderate}`}>
                          {qw.effort === 'easy' ? 'Facile' : qw.effort === 'moderate' ? 'Modéré' : 'Complexe'}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{qw.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Issues */}
        {(['critical', 'warning', 'info'] as const).map((severity) =>
          issuesBySeverity[severity].length > 0 ? (
            <Card key={severity} className={`${severityBg[severity]} print:shadow-none`}>
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2">
                  {severityIcon[severity]}
                  {severity === 'critical' ? 'Problèmes critiques' : severity === 'warning' ? 'Avertissements' : 'Informations'}
                  <Badge variant="outline" className="ml-1 text-xs">{issuesBySeverity[severity].length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {issuesBySeverity[severity].map((issue: AuditIssue, i) => (
                    <div key={i} className="border bg-white rounded-lg p-3 print:break-inside-avoid">
                      <div className="flex items-start gap-2 mb-1">
                        <Badge variant="outline" className="text-xs shrink-0 mt-0.5">{issue.category}</Badge>
                        <p className="text-sm font-medium">{issue.title}</p>
                      </div>
                      <p className="text-xs text-muted-foreground mb-2">{issue.description}</p>
                      {issue.recommendation && (
                        <div className="flex items-start gap-1.5 text-xs text-primary bg-primary/5 rounded px-2 py-1.5">
                          <span className="font-medium shrink-0">→</span>
                          <span>{issue.recommendation}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null,
        )}

        {/* Footer */}
        <div className="text-center pt-4 pb-8">
          <p className="text-xs text-muted-foreground">
            Rapport généré par{' '}
            <span className="font-semibold text-violet-600">SEOProspect</span>
            {' '}· Plateforme d'audit SEO automatisé
          </p>
        </div>
      </div>
    </div>
  );
}
