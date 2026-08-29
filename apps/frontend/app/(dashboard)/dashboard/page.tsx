'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { nextPlan, useBilling } from '@/hooks/useBilling';
import { DashboardMetrics } from '@seoprospect/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Users,
  BarChart2,
  Mail,
  Trophy,
  TrendingUp,
  Search,
  Plus,
  ArrowRight,
  Zap,
  Clock,
  CheckCircle2,
  Circle,
  AlertCircle,
  RefreshCw,
  Lightbulb,
  Loader2,
} from 'lucide-react';

function MetricCard({
  title,
  value,
  icon: Icon,
  suffix,
  color = 'text-muted-foreground',
  href,
}: {
  title: string;
  value: number | string;
  icon: React.ElementType;
  suffix?: string;
  color?: string;
  href?: string;
}) {
  const content = (
    <Card className={href ? 'hover:shadow-md transition-shadow cursor-pointer' : ''}>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-xs font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className={`h-4 w-4 ${color}`} />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">
          {value}
          {suffix && <span className="text-sm font-normal text-muted-foreground ml-1">{suffix}</span>}
        </div>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}

interface DailyUsage {
  auditsToday: number;
  emailsToday: number;
  auditQuotaDaily: number;
  emailQuotaDaily: number;
  planType: string;
}

/**
 * Paywall contextuel : banner visible dès le dashboard quand le quota du jour
 * est consommé à 80 % (amber) ou épuisé (rouge).
 * Le CTA déclenche directement Stripe Checkout vers le plan supérieur
 * (un clic au lieu de deux) ; si Stripe n'est pas configuré ou si
 * l'utilisateur est déjà au plan maximum, fallback vers la page des plans.
 */
function QuotaBanner({ usage }: { usage: DailyUsage }) {
  const router = useRouter();
  const { startCheckout, checkoutPending, openPortal, portalPending } = useBilling({
    // Stripe non configuré → la page Settings propose le fallback email
    onStripeUnavailable: () => router.push('/settings#plans-section'),
  });
  const target = nextPlan(usage.planType);
  // Un abonné existant ne doit JAMAIS repasser par Checkout (cela créerait un
  // second abonnement Stripe = double facturation) : son changement de plan
  // passe par le portail de facturation, avec prorata automatique.
  const isPaidPlan = usage.planType !== 'FREE';
  const upgradePending = isPaidPlan ? portalPending : checkoutPending;
  const triggerUpgrade = () => {
    if (isPaidPlan) openPortal();
    else if (target) startCheckout(target);
  };

  const auditExhausted = usage.auditsToday >= usage.auditQuotaDaily;
  const emailExhausted = usage.emailsToday >= usage.emailQuotaDaily;
  const auditCritical = usage.auditsToday >= usage.auditQuotaDaily * 0.8;
  const emailCritical = usage.emailsToday >= usage.emailQuotaDaily * 0.8;

  if (!auditExhausted && !emailExhausted && !auditCritical && !emailCritical) return null;

  const upgradeCta = (className: string, variant?: 'outline') =>
    target ? (
      <Button
        size="sm"
        variant={variant}
        className={className}
        disabled={upgradePending}
        onClick={triggerUpgrade}
      >
        {upgradePending ? (
          <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Redirection…</>
        ) : (
          <><Zap className="h-3.5 w-3.5 mr-1.5" />Passer à {target}</>
        )}
      </Button>
    ) : (
      <Link href="/settings#plans-section">
        <Button size="sm" variant={variant} className={className}>
          <Zap className="h-3.5 w-3.5 mr-1.5" />
          Voir les plans
        </Button>
      </Link>
    );

  if (auditExhausted || emailExhausted) {
    const blocked = [auditExhausted && 'audits', emailExhausted && 'emails'].filter(Boolean).join(' et ');
    return (
      <Card className="border-red-200 bg-red-50/60">
        <CardContent className="py-3">
          <div className="flex items-center gap-3 flex-wrap">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            <div className="flex-1 min-w-[200px]">
              <p className="text-sm font-semibold text-red-900">Quota quotidien épuisé — {blocked} bloqué{auditExhausted && emailExhausted ? 's' : ''}</p>
              <p className="text-xs text-red-700 mt-0.5">
                Les nouvelles opérations sont bloquées jusqu'à minuit. Passez à un plan supérieur pour continuer dès maintenant.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {upgradeCta('bg-red-600 hover:bg-red-700 text-white text-xs h-8')}
              {target && (
                <Link href="/settings#plans-section" className="text-xs text-red-700 hover:underline whitespace-nowrap">
                  Comparer les plans
                </Link>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const detail = auditCritical
    ? `audits ${usage.auditsToday}/${usage.auditQuotaDaily}`
    : `emails ${usage.emailsToday}/${usage.emailQuotaDaily}`;
  return (
    <Card className="border-amber-200 bg-amber-50/60">
      <CardContent className="py-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Zap className="h-4 w-4 text-amber-600 shrink-0" />
          <p className="text-sm text-amber-800 flex-1 min-w-[200px]">
            Vous approchez de votre quota quotidien ({detail}). Upgradez pour continuer sans interruption.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {upgradeCta('border-amber-300 text-amber-800 hover:bg-amber-100 text-xs h-8', 'outline')}
            {target && (
              <Link href="/settings#plans-section" className="text-xs text-amber-700 hover:underline whitespace-nowrap">
                Comparer
              </Link>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const STATUS_LABELS: Record<string, string> = {
  NEW: 'Nouveau',
  AUDIT_READY: 'Audit prêt',
  MESSAGE_READY: 'Message prêt',
  SENT: 'Envoyé',
  FOLLOWUP_1: 'Relance 1',
  FOLLOWUP_2: 'Relance 2',
  REPLIED: 'Répondu',
  CALL_BOOKED: 'Appel réservé',
  PROPOSAL_SENT: 'Proposition',
  WON: 'Gagné ✓',
  LOST: 'Perdu ✗',
};

/** Surfaces the single best next action the user should take today */
function NextActionCard({ metrics, followUpsDue, staleCount }: { metrics: DashboardMetrics; followUpsDue: number; staleCount: number }) {
  interface Action {
    title: string;
    description: string;
    cta: string;
    href: string;
    color: string;
    bgColor: string;
  }

  // Priority order: follow-ups > stalled leads > no audits > no messages > celebrate
  let action: Action | null = null;

  if (followUpsDue > 0) {
    action = {
      title: `${followUpsDue} relance${followUpsDue > 1 ? 's' : ''} à envoyer`,
      description: 'Des prospects attendent votre suivi. Les relances augmentent significativement le taux de réponse.',
      cta: 'Gérer les relances',
      href: '/followups',
      color: 'text-orange-700',
      bgColor: 'bg-orange-50 border-orange-200',
    };
  } else if (staleCount > 0) {
    action = {
      title: `${staleCount} lead${staleCount > 1 ? 's' : ''} bloqué${staleCount > 1 ? 's' : ''} depuis 14+ jours`,
      description: 'Ces prospects n\'ont eu aucune activité récente. Relancez-les ou marquez-les perdus pour garder un pipeline sain.',
      cta: 'Voir les leads bloqués',
      href: '/leads?stale=14',
      color: 'text-amber-700',
      bgColor: 'bg-amber-50 border-amber-200',
    };
  } else if ((metrics.auditsGenerated ?? 0) === 0 && (metrics.totalLeads ?? 0) > 0) {
    action = {
      title: 'Lancez votre premier audit SEO',
      description: 'Vous avez des leads mais aucun audit. L\'audit SEO révèle les problèmes exacts à mentionner dans votre email.',
      cta: 'Voir les leads',
      href: '/leads',
      color: 'text-violet-700',
      bgColor: 'bg-violet-50 border-violet-200',
    };
  } else if ((metrics.messagesSent ?? 0) === 0 && (metrics.auditsGenerated ?? 0) > 0) {
    action = {
      title: 'Envoyez votre premier email',
      description: 'Vous avez des audits prêts ! Générez un message personnalisé et envoyez votre première campagne.',
      cta: 'Générer un message',
      href: '/leads',
      color: 'text-blue-700',
      bgColor: 'bg-blue-50 border-blue-200',
    };
  } else if ((metrics.totalLeads ?? 0) === 0) {
    action = {
      title: 'Trouvez votre premier prospect',
      description: 'Utilisez la découverte IA pour trouver des entreprises locales avec des sites mal optimisés.',
      cta: 'Découvrir des prospects',
      href: '/discover',
      color: 'text-blue-700',
      bgColor: 'bg-blue-50 border-blue-200',
    };
  } else if ((metrics.replies ?? 0) > 0 && (metrics.won ?? 0) === 0) {
    const replies = metrics.replies ?? 0;
    action = {
      title: `${replies} prospect${replies > 1 ? 's ont' : ' a'} répondu`,
      description: 'Des leads ont répondu — contactez-les rapidement pour maximiser votre taux de conversion.',
      cta: 'Voir le pipeline',
      href: '/pipeline',
      color: 'text-emerald-700',
      bgColor: 'bg-emerald-50 border-emerald-200',
    };
  }

  if (!action) return null;

  return (
    <Card className={`border ${action.bgColor}`}>
      <CardContent className="py-4">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg ${action.bgColor} shrink-0`}>
            <Lightbulb className={`h-4 w-4 ${action.color}`} />
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-semibold ${action.color}`}>{action.title}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{action.description}</p>
          </div>
          <Link href={action.href} className="shrink-0">
            {/* `border-current/30` ne génère aucune classe exploitable en Tailwind
                v3 (currentColor n'a pas de canaux RVB sur lesquels appliquer un
                mix d'opacité) — le bouton gardait silencieusement la bordure grise
                par défaut au lieu de la teinte de l'action. On réutilise la classe
                border-X-200 déjà définie par action.bgColor (ex. "bg-orange-50
                border-orange-200"), cohérente avec le fond de la card. */}
            <Button size="sm" variant="outline" className={`text-xs ${action.color} ${action.bgColor.split(' ')[1]}`}>
              {action.cta}
              <ArrowRight className="h-3 w-3 ml-1" />
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

function OnboardingChecklist({ metrics }: { metrics: DashboardMetrics }) {
  const steps = [
    {
      label: 'Découvrez votre premier prospect',
      done: metrics.totalLeads > 0,
      href: '/discover',
      cta: 'Découvrir',
    },
    {
      label: 'Lancez un audit SEO',
      done: metrics.auditsGenerated > 0,
      href: '/leads',
      cta: 'Voir les leads',
    },
    {
      label: 'Envoyez votre premier email',
      done: metrics.messagesSent > 0,
      href: '/leads',
      cta: 'Envoyer',
    },
    {
      label: 'Obtenez une réponse',
      done: (metrics.replies ?? 0) > 0,
      href: '/pipeline',
      cta: 'Pipeline',
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  const pct = Math.round((completed / steps.length) * 100);

  if (completed === steps.length) return null;

  return (
    <Card className="border-violet-200 bg-gradient-to-r from-violet-50/50 to-blue-50/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <Zap className="h-4 w-4 text-violet-600" />
            Démarrage rapide — {completed}/{steps.length} étapes complétées
          </CardTitle>
          <span className="text-xs font-semibold text-violet-700">{pct}%</span>
        </div>
        <div className="h-1.5 bg-violet-100 rounded-full overflow-hidden mt-2">
          <div
            className="h-full bg-gradient-to-r from-violet-500 to-blue-500 rounded-full transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {steps.map((step, i) => (
            <div key={i} className="flex items-center gap-2.5">
              {step.done ? (
                <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
              ) : (
                <Circle className="h-4 w-4 text-violet-200 shrink-0" />
              )}
              <span className={`text-xs ${step.done ? 'text-muted-foreground line-through' : 'text-gray-700'}`}>
                {step.label}
              </span>
              {!step.done && (
                <Link href={step.href} className="ml-auto">
                  <Button size="sm" variant="ghost" className="h-6 text-xs text-violet-600 px-2">
                    {step.cta} →
                  </Button>
                </Link>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const queryClient = useQueryClient();
  const { data: metrics, isLoading, isError } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async (): Promise<DashboardMetrics> => {
      const { data } = await api.get('/analytics/dashboard');
      return data;
    },
  });

  const { data: recentLeads } = useQuery({
    queryKey: ['recent-leads'],
    queryFn: async () => {
      const { data } = await api.get('/leads', { params: { limit: 5, page: 1 } });
      return data?.data ?? [];
    },
  });

  // Filtre serveur `due=true` : seules les relances arrivées à échéance sont
  // retournées — plus besoin de télécharger toutes les relances planifiées
  // pour les filtrer côté client.
  const { data: followUpsDue } = useQuery({
    queryKey: ['followups-due'],
    queryFn: async () => {
      const { data } = await api.get('/followups', { params: { status: 'SCHEDULED', due: true } });
      return Array.isArray(data) ? data : [];
    },
  });

  // Quota du jour — alimente le banner paywall contextuel
  const { data: usage } = useQuery({
    queryKey: ['daily-usage'],
    queryFn: async (): Promise<DailyUsage> => {
      const { data } = await api.get('/analytics/usage');
      return data;
    },
    refetchInterval: 60_000,
  });

  // Nombre de leads sans activité depuis 14+ jours (filtre serveur staleDays).
  // limit: 1 — seul le total nous intéresse, pas les lignes.
  const { data: staleCount } = useQuery({
    queryKey: ['stale-leads-count'],
    queryFn: async (): Promise<number> => {
      const { data } = await api.get('/leads', { params: { staleDays: 14, limit: 1, page: 1 } });
      return typeof data?.total === 'number' ? data.total : 0;
    },
    staleTime: 5 * 60_000,
  });

  if (isLoading) {
    return (
      <div>
        <Skeleton className="h-8 w-48 mb-6" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <div>
          <p className="font-semibold text-gray-800">Impossible de charger le dashboard</p>
          <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['dashboard'] })}>
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Réessayer
        </Button>
      </div>
    );
  }

  // Le serveur ne renvoie déjà que les relances dues (due=true) ; le filtre
  // client reste en défense en profondeur si le cache contient d'anciennes données.
  const dueCount = Array.isArray(followUpsDue)
    ? followUpsDue.filter((fu: { scheduledAt: string }) => new Date(fu.scheduledAt) <= new Date()).length
    : (metrics?.followUpsDueToday ?? 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Vue d'ensemble de votre activité de prospection</p>
        </div>
        <div className="flex gap-2">
          <Link href="/discover">
            <Button size="sm" variant="outline">
              <Search className="h-4 w-4 mr-2 text-blue-500" />
              Découvrir
            </Button>
          </Link>
          {/* ?new=1 : ouvre directement le formulaire de création sur /leads —
              le CTA tient sa promesse au lieu d'exiger un second clic. */}
          <Link href="/leads?new=1">
            <Button size="sm">
              <Plus className="h-4 w-4 mr-2" />
              Ajouter un lead
            </Button>
          </Link>
        </div>
      </div>

      {/* Paywall contextuel — quota 80 % / 100 % */}
      {usage && <QuotaBanner usage={usage} />}

      {/* Next action recommendation */}
      {metrics && <NextActionCard metrics={metrics} followUpsDue={dueCount} staleCount={staleCount ?? 0} />}

      {/* Onboarding checklist — only shown once user has at least 1 lead (avoid double-messaging with NextActionCard) */}
      {metrics && metrics.totalLeads > 0 && <OnboardingChecklist metrics={metrics} />}

      {/* Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <MetricCard title="Total Leads" value={metrics?.totalLeads ?? 0} icon={Users} color="text-blue-500" href="/leads" />
        <MetricCard title="Audits réalisés" value={metrics?.auditsGenerated ?? 0} icon={BarChart2} color="text-violet-500" href="/analytics" />
        <MetricCard title="Emails envoyés" value={metrics?.messagesSent ?? 0} icon={Mail} color="text-pink-500" href="/analytics" />
        <MetricCard
          title="Relances dues"
          value={dueCount}
          icon={Clock}
          color={dueCount > 0 ? 'text-orange-500' : 'text-muted-foreground'}
          href="/followups"
        />
        <MetricCard title="Gagnés" value={metrics?.won ?? 0} icon={Trophy} color="text-emerald-500" href="/pipeline" />
        <MetricCard
          title="Conversion"
          value={metrics?.conversionRate ?? 0}
          icon={TrendingUp}
          suffix="%"
          color="text-teal-500"
          href="/analytics"
        />
      </div>

      {/* Bottom grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pipeline overview */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">Pipeline</CardTitle>
            <Link href="/pipeline">
              <Button variant="ghost" size="sm" className="text-xs h-7">
                Vue kanban <ArrowRight className="h-3 w-3 ml-1" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-0">
            {[
              { label: 'Audits SEO réalisés', value: metrics?.auditsGenerated ?? 0, color: 'bg-violet-500', href: '/analytics' },
              { label: 'Répondu', value: metrics?.replies ?? 0, color: 'bg-emerald-500', href: '/pipeline' },
              { label: 'Appel réservé', value: metrics?.callsBooked ?? 0, color: 'bg-blue-500', href: '/pipeline' },
              { label: 'Proposition envoyée', value: metrics?.proposalsSent ?? 0, color: 'bg-orange-500', href: '/pipeline' },
              { label: 'Gagné', value: metrics?.won ?? 0, color: 'bg-teal-500', href: '/pipeline' },
              { label: 'Perdu', value: metrics?.lost ?? 0, color: 'bg-red-400', href: '/pipeline' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-3 py-2 border-b last:border-0">
                <div className={`w-2 h-2 rounded-full ${item.color} shrink-0`} />
                <span className="text-sm text-muted-foreground flex-1">{item.label}</span>
                <span className="text-sm font-semibold">{item.value}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Right column */}
        <div className="space-y-4">
          {/* Follow-ups alert */}
          {dueCount > 0 && (
            <Card className="border-orange-200 bg-orange-50/50">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Clock className="h-4 w-4 text-orange-500" />
                  Relances à envoyer
                </CardTitle>
                <Link href="/followups">
                  <Button variant="ghost" size="sm" className="text-xs h-7">
                    Gérer <ArrowRight className="h-3 w-3 ml-1" />
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-black text-orange-600">{dueCount}</p>
                <p className="text-xs text-muted-foreground">relance{dueCount > 1 ? 's' : ''} en attente d'envoi</p>
              </CardContent>
            </Card>
          )}

          {/* Recent leads */}
          <Card>
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-sm">Leads récents</CardTitle>
              <Link href="/leads">
                <Button variant="ghost" size="sm" className="text-xs h-7">
                  Tous les leads <ArrowRight className="h-3 w-3 ml-1" />
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {Array.isArray(recentLeads) && recentLeads.length > 0 ? (
                <div className="space-y-1">
                  {recentLeads.slice(0, 5).map((lead: { id: string; companyName: string; website: string; pipelineStatus: string; leadScore: number }) => {
                    const scoreColor = !lead.leadScore
                      ? 'text-muted-foreground'
                      : lead.leadScore >= 70
                      ? 'text-green-600'
                      : lead.leadScore >= 40
                      ? 'text-yellow-600'
                      : 'text-red-500';
                    return (
                      <Link key={lead.id} href={`/leads/${lead.id}`}>
                        <div className="flex items-center justify-between py-2 hover:bg-accent rounded-md px-2 -mx-2 transition-colors cursor-pointer">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">{lead.companyName}</p>
                            <p className="text-xs text-muted-foreground truncate">{lead.website?.replace(/^https?:\/\//, '')}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 ml-2">
                            {lead.leadScore > 0 && (
                              <span className={`text-xs font-semibold ${scoreColor}`}>{lead.leadScore}</span>
                            )}
                            <Badge variant="outline" className="text-xs">
                              {STATUS_LABELS[lead.pipelineStatus] ?? lead.pipelineStatus?.replace(/_/g, ' ')}
                            </Badge>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-6 space-y-3">
                  <p className="text-sm text-muted-foreground">Aucun lead pour l'instant</p>
                  <Link href="/discover">
                    <Button size="sm" variant="outline">
                      <Search className="h-3.5 w-3.5 mr-1.5" />
                      Découvrir des prospects
                    </Button>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Quick tip */}
          {(metrics?.totalLeads ?? 0) > 0 && (metrics?.messagesSent ?? 0) === 0 && (
            <Card className="border-blue-100 bg-blue-50/30">
              <CardContent className="py-4">
                <div className="flex items-start gap-3">
                  <Zap className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-blue-900">Conseil</p>
                    <p className="text-xs text-blue-700 mt-0.5">Lancez un audit SEO sur votre lead, puis générez un message personnalisé basé sur les résultats pour maximiser votre taux de réponse.</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
