'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { DashboardMetrics } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TrendingUp, Users, Mail, Trophy, BarChart2, Clock, MailOpen, MailX, AlertCircle, RefreshCw, ExternalLink, ArrowUp, ArrowDown, Minus, Tag, Hourglass } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';

interface FunnelStage {
  status: string;
  count: number;
  percentage: number;
}

interface PipelineFunnel {
  stages: FunnelStage[];
  total: number;
}

interface WeeklyTrends {
  days: { date: string; leadsAdded: number; auditsRun: number; emailsSent: number }[];
  thisWeek: { leads: number; audits: number; emails: number };
  lastWeek: { leads: number; audits: number; emails: number };
}

interface NicheBreakdown {
  niche: string;
  leadCount: number;
  avgScore: number;
  wonCount: number;
}

/** Conversion basée sur les événements de pipeline (voir /analytics/conversion). */
interface ConversionRates {
  totalLeads: number;
  reachedSent: number;
  reachedReplied: number;
  won: number;
}

const STATUS_LABELS: Record<string, { label: string; color: string; bgColor: string }> = {
  NEW: { label: 'Nouveau', color: 'text-gray-600', bgColor: 'bg-gray-400' },
  AUDIT_READY: { label: 'Audit prêt', color: 'text-violet-600', bgColor: 'bg-violet-500' },
  MESSAGE_READY: { label: 'Message prêt', color: 'text-blue-600', bgColor: 'bg-blue-500' },
  SENT: { label: 'Envoyé', color: 'text-cyan-600', bgColor: 'bg-cyan-500' },
  FOLLOWUP_1: { label: 'Relance 1', color: 'text-teal-600', bgColor: 'bg-teal-500' },
  FOLLOWUP_2: { label: 'Relance 2', color: 'text-green-600', bgColor: 'bg-green-500' },
  REPLIED: { label: 'Répondu', color: 'text-emerald-600', bgColor: 'bg-emerald-500' },
  CALL_BOOKED: { label: 'Appel réservé', color: 'text-lime-600', bgColor: 'bg-lime-500' },
  PROPOSAL_SENT: { label: 'Proposition', color: 'text-orange-600', bgColor: 'bg-orange-500' },
  WON: { label: 'Gagné', color: 'text-green-700', bgColor: 'bg-green-600' },
  LOST: { label: 'Perdu', color: 'text-red-600', bgColor: 'bg-red-400' },
};

function StatCard({
  title,
  value,
  sub,
  icon: Icon,
  color,
  href,
}: {
  title: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  color: string;
  href?: string;
}) {
  const card = (
    <Card className={href ? 'hover:shadow-md transition-shadow cursor-pointer h-full' : ''}>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">{title}</p>
            <p className="text-3xl font-black">{value}</p>
            {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
          </div>
          <div className={`p-2.5 rounded-xl ${color} bg-opacity-10`}>
            <Icon className={`h-5 w-5 ${color.replace('bg-', 'text-')}`} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{card}</Link> : card;
}

export default function AnalyticsPage() {
  const queryClient = useQueryClient();

  const { data: metrics, isLoading: metricsLoading, isError: metricsError } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async (): Promise<DashboardMetrics> => (await api.get('/analytics/dashboard')).data,
  });

  const { data: funnel, isLoading: funnelLoading, isError: funnelError } = useQuery({
    queryKey: ['funnel'],
    queryFn: async (): Promise<PipelineFunnel> => (await api.get('/analytics/funnel')).data,
  });

  const { data: trends } = useQuery({
    queryKey: ['trends'],
    queryFn: async (): Promise<WeeklyTrends> => (await api.get('/analytics/trends')).data,
  });

  const { data: niches } = useQuery({
    queryKey: ['niches'],
    queryFn: async (): Promise<NicheBreakdown[]> => (await api.get('/analytics/niches')).data,
  });

  // Taux de conversion basés sur l'HISTORIQUE (pipeline_events), pas sur
  // l'état courant du funnel : un lead SENT passé LOST reste compté dans
  // « Emails envoyés » — l'ancien calcul dérivé de /funnel le faisait sortir
  // du dénominateur et gonflait les taux à mesure du nettoyage du pipeline.
  const { data: conversion } = useQuery({
    queryKey: ['conversion-rates'],
    queryFn: async (): Promise<ConversionRates> => (await api.get('/analytics/conversion')).data,
  });

  // Leads bloqués 14+ jours — répartition par étape calculée exactement côté
  // serveur (GROUP BY), quel que soit le volume. Avant, cette répartition
  // était dérivée côté client d'un `/leads?staleDays=14&limit=200` : au-delà
  // de 200 leads bloqués simultanément, la somme des chips par étape ne
  // correspondait plus au total affiché juste au-dessus (lui exact) — voir
  // AnalyticsService.getStaleLeadsBreakdown.
  const { data: staleData } = useQuery({
    queryKey: ['stale-leads-breakdown'],
    queryFn: async (): Promise<{ total: number; byStage: Record<string, number> }> =>
      (await api.get('/analytics/stale-breakdown')).data,
    staleTime: 5 * 60 * 1000,
  });

  const staleTotal = staleData?.total ?? 0;
  const staleByStage = staleData?.byStage ?? {};

  const isLoading = metricsLoading || funnelLoading;
  const isError = metricsError || funnelError;

  const maxCount = Math.max(...(funnel?.stages.map((s) => s.count) ?? [1]), 1);

  const total = funnel?.total ?? 0;

  // Dénominateurs/numérateurs événementiels : « a atteint ce stade au moins
  // une fois », indépendamment du statut actuel (LOST inclus).
  const conversionStages = conversion
    ? [
        {
          from: 'Leads totaux',
          to: 'Emails envoyés',
          fromVal: conversion.totalLeads,
          toVal: conversion.reachedSent,
        },
        {
          from: 'Emails envoyés',
          to: 'Réponses reçues',
          fromVal: conversion.reachedSent,
          toVal: conversion.reachedReplied,
        },
        {
          from: 'Réponses',
          to: 'Deals gagnés',
          fromVal: conversion.reachedReplied,
          toVal: conversion.won,
        },
      ]
    : [];

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <div>
          <p className="font-semibold text-gray-800">Impossible de charger les analytics</p>
          <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { queryClient.invalidateQueries({ queryKey: ['dashboard'] }); queryClient.invalidateQueries({ queryKey: ['funnel'] }); }}
        >
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Réessayer
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold">Analytics</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Performance de votre pipeline de prospection</p>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          title="Total leads"
          value={metrics?.totalLeads ?? 0}
          icon={Users}
          color="bg-blue-500"
          sub="dans votre pipeline"
          href="/leads"
        />
        <StatCard
          title="Audits SEO réalisés"
          value={metrics?.auditsGenerated ?? 0}
          icon={BarChart2}
          color="bg-violet-500"
        />
        <StatCard
          title="Taux de conversion"
          value={`${metrics?.conversionRate ?? 0}%`}
          icon={TrendingUp}
          color="bg-emerald-500"
          sub="leads → clients gagnés"
        />
        <StatCard title="Emails envoyés" value={metrics?.messagesSent ?? 0} icon={Mail} color="bg-pink-500" />
        <StatCard
          title="Taux d'ouverture"
          value={`${metrics?.emailOpenRate ?? 0}%`}
          icon={MailOpen}
          color="bg-teal-500"
          sub={`${metrics?.emailsOpened ?? 0} ouverture${(metrics?.emailsOpened ?? 0) > 1 ? 's' : ''}`}
        />
        <StatCard title="Clients gagnés" value={metrics?.won ?? 0} icon={Trophy} color="bg-green-500" href="/pipeline" />
        <StatCard
          title="Emails bouncés"
          value={metrics?.emailsBounced ?? 0}
          icon={MailX}
          color="bg-red-400"
          sub="hard bounces"
        />
        <StatCard title="Relances dues" value={metrics?.followUpsDueToday ?? 0} icon={Clock} color="bg-orange-500" href="/followups" />
      </div>

      {/* Weekly trends */}
      {trends && (() => {
        const trendBadge = (thisW: number, lastW: number) => {
          const diff = thisW - lastW;
          if (lastW === 0 && thisW === 0) return <span className="flex items-center gap-0.5 text-xs text-muted-foreground"><Minus className="h-3 w-3" />—</span>;
          if (diff > 0) return <span className="flex items-center gap-0.5 text-xs text-green-600 font-medium"><ArrowUp className="h-3 w-3" />+{diff} vs sem. préc.</span>;
          if (diff < 0) return <span className="flex items-center gap-0.5 text-xs text-red-500 font-medium"><ArrowDown className="h-3 w-3" />{diff} vs sem. préc.</span>;
          return <span className="flex items-center gap-0.5 text-xs text-muted-foreground"><Minus className="h-3 w-3" />Stable</span>;
        };

        const maxBarVal = Math.max(...trends.days.map((d) => Math.max(d.leadsAdded, d.auditsRun, d.emailsSent)), 1);

        return (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Activité des 7 derniers jours</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Trend badges */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                {[
                  { label: 'Leads ajoutés', tw: trends.thisWeek.leads, lw: trends.lastWeek.leads, color: 'text-blue-600' },
                  { label: 'Audits réalisés', tw: trends.thisWeek.audits, lw: trends.lastWeek.audits, color: 'text-violet-600' },
                  { label: 'Emails envoyés', tw: trends.thisWeek.emails, lw: trends.lastWeek.emails, color: 'text-pink-600' },
                  // Métrique globale (tous envois confondus), pas hebdomadaire —
                  // le libellé le précise pour ne pas mentir dans une card "7 derniers jours".
                  { label: 'Taux d\'ouverture (global)', tw: metrics?.emailOpenRate ?? 0, lw: 0, color: 'text-teal-600', suffix: '%', noTrend: true },
                ].map((item) => (
                  <div key={item.label} className="text-center p-3 bg-gray-50 rounded-xl">
                    <p className={`text-2xl font-black ${item.color}`}>{item.tw}{'suffix' in item ? item.suffix : ''}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{item.label}</p>
                    <div className="flex justify-center mt-1.5">
                      {'noTrend' in item && item.noTrend
                        ? <span className="text-xs text-muted-foreground">{metrics?.emailsOpened ?? 0} ouverture{(metrics?.emailsOpened ?? 0) !== 1 ? 's' : ''}</span>
                        : trendBadge(item.tw, item.lw)
                      }
                    </div>
                  </div>
                ))}
              </div>

              {/* Daily bar chart (stacked) */}
              <div className="flex items-end gap-1.5 h-24">
                {trends.days.map((day) => {
                  const dayLabel = new Date(day.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
                  return (
                    <div key={day.date} className="flex-1 flex flex-col items-center gap-0.5">
                      <div className="w-full flex flex-col justify-end gap-px" style={{ height: '80px' }}>
                        {[
                          { val: day.leadsAdded, color: 'bg-blue-400', unit: 'lead(s) ajouté(s)' },
                          { val: day.auditsRun, color: 'bg-violet-400', unit: 'audit(s) réalisé(s)' },
                          { val: day.emailsSent, color: 'bg-pink-400', unit: 'email(s) envoyé(s)' },
                        ].map(({ val, color, unit }) => {
                          const h = maxBarVal > 0 ? Math.max((val / maxBarVal) * 72, val > 0 ? 4 : 0) : 0;
                          return h > 0 ? (
                            <div
                              key={color}
                              className={`w-full rounded-sm ${color} opacity-80`}
                              style={{ height: `${h}px` }}
                              title={`${val} ${unit}`}
                            />
                          ) : null;
                        })}
                      </div>
                      <p className="text-[9px] text-muted-foreground whitespace-nowrap">{dayLabel}</p>
                    </div>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="flex items-center justify-center gap-4 mt-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-400 inline-block" />Leads</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-violet-400 inline-block" />Audits</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-pink-400 inline-block" />Emails</span>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Conversion rates — masquée tant que /analytics/conversion n'a pas
          répondu (même dégradation silencieuse que les cards trends/niches). */}
      {conversion && (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Taux de conversion par étape</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {conversionStages.map((stage, i) => {
              const rate = stage.fromVal > 0 ? Math.round((stage.toVal / stage.fromVal) * 100) : 0;
              return (
                <div key={i} className="text-center p-4 bg-gray-50 rounded-xl">
                  <p className="text-3xl font-black text-gray-900">{rate}%</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {stage.from} → {stage.to}
                  </p>
                  <p className="text-xs font-medium text-gray-600 mt-1">
                    {stage.toVal} / {stage.fromVal}
                  </p>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Basé sur l&apos;historique complet : un lead compté « email envoyé » le reste
            même s&apos;il est ensuite marqué perdu.
          </p>
        </CardContent>
      </Card>
      )}

      {/* Pipeline funnel bars */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Distribution du pipeline</CardTitle>
        </CardHeader>
        <CardContent>
          {total === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Users className="h-8 w-8 mx-auto mb-3 opacity-30" />
              <p className="font-medium">Aucun lead dans le pipeline</p>
              <p className="text-sm">Ajoutez des leads pour voir la distribution</p>
            </div>
          ) : (
            <div className="space-y-3">
              {(funnel?.stages ?? []).filter((s) => s.count > 0).map((stage) => {
                const meta = STATUS_LABELS[stage.status];
                const barWidth = maxCount > 0 ? (stage.count / maxCount) * 100 : 0;
                return (
                  <div key={stage.status} className="flex items-center gap-4 group">
                    <div className="w-32 shrink-0">
                      <Link
                        href={`/leads?status=${stage.status}`}
                        className="text-xs font-medium text-right block hover:text-primary transition-colors"
                        title="Voir ces leads"
                      >
                        {meta?.label ?? stage.status}
                        <ExternalLink className="inline h-2.5 w-2.5 ml-1 opacity-0 group-hover:opacity-60" />
                      </Link>
                    </div>
                    <div className="flex-1 flex items-center gap-3">
                      <div className="flex-1 h-7 bg-gray-100 rounded-lg overflow-hidden">
                        <div
                          className={`h-full ${meta?.bgColor ?? 'bg-gray-400'} rounded-lg transition-all flex items-center justify-end pr-2`}
                          style={{ width: `${Math.max(barWidth, 3)}%` }}
                        >
                          <span className="text-white text-xs font-bold">{stage.count}</span>
                        </div>
                      </div>
                      <div className="w-16 shrink-0 text-right">
                        <Badge variant="outline" className="text-xs">
                          {stage.percentage.toFixed(1)}%
                        </Badge>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bounce alert */}
      {(metrics?.emailsBounced ?? 0) > 3 && (
        <Card className="border-red-200 bg-red-50/30">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <MailX className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-red-900">{metrics?.emailsBounced} emails ont bounced</p>
                <p className="text-xs text-red-700 mt-1">
                  Les bounces répétés dégradent votre réputation d'expéditeur de manière irréversible.
                  Vérifiez les adresses email de contact des leads concernés et supprimez ceux qui sont invalides.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Top niches breakdown */}
      {niches && niches.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Tag className="h-4 w-4 text-violet-500" />
              Répartition par niche
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {(() => {
                // Calculé une seule fois avant la boucle plutôt qu'à chaque
                // itération (Math.max(...niches.map(...)) ré-exécuté N fois pour
                // N niches — coût négligeable ici mais inutile).
                const maxLeads = Math.max(...niches.map((x) => x.leadCount), 1);
                return niches.map((n) => {
                const barWidth = (n.leadCount / maxLeads) * 100;
                const scoreColor = n.avgScore >= 70 ? 'text-green-600' : n.avgScore >= 40 ? 'text-yellow-600' : n.avgScore > 0 ? 'text-red-500' : 'text-muted-foreground';
                return (
                  <div key={n.niche} className="flex items-center gap-3 group">
                    <div className="w-28 shrink-0">
                      <Link
                        href={`/leads?niche=${encodeURIComponent(n.niche)}`}
                        className="text-xs font-medium truncate block hover:text-primary transition-colors"
                        title={n.niche}
                      >
                        {n.niche}
                      </Link>
                    </div>
                    <div className="flex-1 h-6 bg-gray-100 rounded-lg overflow-hidden">
                      <div
                        className="h-full bg-violet-400 rounded-lg transition-all flex items-center justify-end pr-2"
                        style={{ width: `${Math.max(barWidth, 5)}%` }}
                      >
                        <span className="text-white text-[10px] font-bold">{n.leadCount}</span>
                      </div>
                    </div>
                    <div className="w-24 shrink-0 flex items-center gap-3 text-xs">
                      <span className={`font-medium ${scoreColor}`} title="Score SEO moyen">
                        {n.avgScore > 0 ? `Score ${n.avgScore}` : '—'}
                      </span>
                      {n.wonCount > 0 && (
                        <span className="text-green-600 font-medium" title={`${n.wonCount} lead(s) gagné(s)`}>
                          ✓{n.wonCount}
                        </span>
                      )}
                    </div>
                  </div>
                );
                });
              })()}
            </div>
            <p className="text-xs text-muted-foreground mt-4">
              Score SEO moyen · ✓ = leads gagnés dans cette niche
            </p>
          </CardContent>
        </Card>
      )}

      {/* Stale leads insight */}
      {staleTotal > 0 && (
        <Card className="border-orange-200 bg-orange-50/30">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <Hourglass className="h-4 w-4 text-orange-600 mt-0.5 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium text-orange-900">
                  {staleTotal} lead{staleTotal > 1 ? 's' : ''} bloqué{staleTotal > 1 ? 's' : ''} depuis 14+ jours
                </p>
                <p className="text-xs text-orange-700 mt-1 mb-2">
                  Ces leads n'ont pas bougé de stade depuis plus de 2 semaines. Relancez-les ou marquez-les comme perdus.
                </p>
                <div className="flex flex-wrap gap-2 items-center">
                  <Link href="/leads?stale=14">
                    <span className="inline-flex items-center gap-1 text-xs bg-orange-600 text-white px-2.5 py-1 rounded-full hover:bg-orange-700 transition-colors cursor-pointer font-medium">
                      Voir tous les leads bloqués →
                    </span>
                  </Link>
                  {Object.entries(staleByStage).map(([status, count]) => (
                    <Link key={status} href={`/leads?status=${status}&stale=14`}>
                      <span className="inline-flex items-center gap-1 text-xs bg-orange-100 text-orange-800 border border-orange-200 px-2 py-0.5 rounded-full hover:bg-orange-200 transition-colors cursor-pointer">
                        {STATUS_LABELS[status]?.label ?? status} · {count}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tips */}
      {(metrics?.conversionRate ?? 0) < 5 && total > 5 && (
        <Card className="border-amber-200 bg-amber-50/30">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <TrendingUp className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-amber-900">Votre taux de conversion est faible</p>
                <ul className="text-xs text-amber-800 mt-1.5 space-y-1">
                  <li>→ Personnalisez vos messages en utilisant les données de l'audit SEO</li>
                  <li>→ Vérifiez que vos emails ne tombent pas en spam (SMTP personnalisé)</li>
                  <li>→ Ciblez des prospects avec un score SEO &lt;60 — ils ont plus besoin d'aide</li>
                </ul>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
