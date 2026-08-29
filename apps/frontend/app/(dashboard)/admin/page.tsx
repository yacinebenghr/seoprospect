'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Users,
  BarChart2,
  Mail,
  Cpu,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Skull,
  ShieldAlert,
} from 'lucide-react';

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  planType: string;
  isActive: boolean;
  createdAt: string;
  leadCount: number;
  auditCount: number;
  emailCount: number;
  lastActivityAt: string | null;
}

interface AdminStats {
  users: {
    total: number;
    byPlan: Record<string, number>;
    newLast7Days: number;
    newLast30Days: number;
  };
  leads: { total: number };
  audits: {
    total: number;
    done: number;
    failed: number;
    pending: number;
  };
  emails: { total: number };
  queue: {
    pending: number;
    processing: number;
    failed: number;
    dead: number;
  };
}

const PLAN_COLORS: Record<string, string> = {
  FREE: 'bg-gray-100 text-gray-700',
  STARTER: 'bg-blue-100 text-blue-700',
  PRO: 'bg-violet-100 text-violet-700',
  AGENCY: 'bg-amber-100 text-amber-700',
};

/** « il y a 3 j », « il y a 2 h », « à l'instant » — pour la colonne activité. */
function relativeTime(iso: string | null): string {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 0) return '—';
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `il y a ${days} j`;
  const months = Math.floor(days / 30);
  if (months < 12) return `il y a ${months} mois`;
  return `il y a ${Math.floor(months / 12)} an${Math.floor(months / 12) > 1 ? 's' : ''}`;
}

function StatRow({ label, value, sub, icon: Icon, color }: {
  label: string;
  value: number | string;
  sub?: string;
  icon: React.ElementType;
  color?: string;
}) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b last:border-0">
      <div className="flex items-center gap-2.5">
        <Icon className={`h-4 w-4 ${color ?? 'text-muted-foreground'}`} />
        <div>
          <p className="text-sm font-medium">{label}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <span className="text-sm font-bold">{value}</span>
    </div>
  );
}

export default function AdminPage() {
  const queryClient = useQueryClient();

  const { data: stats, isLoading, isError, error, dataUpdatedAt } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: async (): Promise<AdminStats> => (await api.get('/admin/stats')).data,
    refetchInterval: 30_000,
  });

  // Tableau utilisateurs : moins volatil que les stats — pas de refetch 30 s.
  const { data: users, isLoading: usersLoading, isError: usersError } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async (): Promise<AdminUserRow[]> => (await api.get('/admin/users')).data,
    staleTime: 60_000,
  });

  const isAccessDenied =
    isError &&
    (error as { response?: { status?: number } })?.response?.status === 403;

  if (isLoading) {
    return (
      <div className="max-w-4xl space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (isAccessDenied) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4 text-center">
        <ShieldAlert className="h-12 w-12 text-red-400" />
        <div>
          <p className="font-semibold text-gray-800">Accès refusé</p>
          <p className="text-sm text-muted-foreground mt-1">
            Votre compte n'est pas administrateur.
          </p>
          <p className="text-xs text-muted-foreground/70 mt-0.5">
            Pour obtenir l'accès, ajoutez votre email à la variable{' '}
            <code className="font-mono bg-gray-100 px-1 rounded">ADMIN_EMAILS</code> du serveur.
          </p>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <div>
          <p className="font-semibold text-gray-800">Impossible de charger les stats admin</p>
          <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['admin-stats'] })}>
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Réessayer
        </Button>
      </div>
    );
  }

  if (!stats) return null;

  const auditSuccessRate =
    stats.audits.total > 0
      ? Math.round((stats.audits.done / stats.audits.total) * 100)
      : 0;

  const queueHealthy =
    stats.queue.failed === 0 && stats.queue.dead === 0;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">Panel Admin</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Vue plateforme — actualisé toutes les 30s
            {dataUpdatedAt > 0 && (
              <span className="ml-1.5 text-xs text-muted-foreground/60">
                (màj {new Date(dataUpdatedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })})
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${queueHealthy ? 'bg-green-500' : 'bg-red-500'} animate-pulse`} />
          <span className="text-xs text-muted-foreground">
            {queueHealthy ? 'Plateforme saine' : 'Alertes queue'}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              // Le tableau "admin-users" a son propre staleTime (60s, moins
              // volatil que les stats) et n'était jamais rafraîchi par ce
              // bouton ni par le refetchInterval de 30s — un admin cliquant
              // "Actualiser" pour vérifier l'activité récente d'un compte
              // précis ne voyait jamais l'effet de son clic sur ce tableau.
              queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
              queryClient.invalidateQueries({ queryKey: ['admin-users'] });
            }}
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Actualiser
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Users */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-500" />
              Utilisateurs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatRow label="Total" value={stats.users.total} icon={Users} color="text-blue-500" />
            <StatRow label="Nouveaux (7 jours)" value={stats.users.newLast7Days} icon={Users} />
            <StatRow label="Nouveaux (30 jours)" value={stats.users.newLast30Days} icon={Users} />
            <div className="pt-3 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground mb-2">Répartition par plan</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(stats.users.byPlan).map(([plan, count]) => {
                  const pct = stats.users.total > 0
                    ? Math.round((count / stats.users.total) * 100)
                    : 0;
                  return (
                    <div key={plan} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${PLAN_COLORS[plan] ?? 'bg-gray-100 text-gray-700'}`}>
                      <span>{plan}</span>
                      <span className="font-bold">{count}</span>
                      <span className="opacity-60">({pct}%)</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Audits */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-violet-500" />
              Audits SEO
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatRow label="Total audits" value={stats.audits.total} icon={BarChart2} color="text-violet-500" />
            <StatRow label="Terminés" value={stats.audits.done} icon={CheckCircle2} color="text-green-500" />
            <StatRow label="Échoués" value={stats.audits.failed} icon={XCircle} color={stats.audits.failed > 0 ? 'text-red-500' : 'text-muted-foreground'} />
            <StatRow label="En attente" value={stats.audits.pending} icon={Clock} color="text-yellow-500" />
            <div className="pt-3">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-muted-foreground">Taux de succès</span>
                <span className={`font-semibold ${auditSuccessRate >= 90 ? 'text-green-600' : auditSuccessRate >= 70 ? 'text-yellow-600' : 'text-red-600'}`}>
                  {auditSuccessRate}%
                </span>
              </div>
              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${auditSuccessRate >= 90 ? 'bg-green-500' : auditSuccessRate >= 70 ? 'bg-yellow-400' : 'bg-red-500'}`}
                  style={{ width: `${auditSuccessRate}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Leads & Emails */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Mail className="h-4 w-4 text-pink-500" />
              Données plateforme
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatRow label="Leads total" value={stats.leads.total} icon={Users} color="text-blue-500" />
            <StatRow label="Emails envoyés" value={stats.emails.total} icon={Mail} color="text-pink-500" />
            {stats.leads.total > 0 && (
              <div className="pt-2 text-xs text-muted-foreground">
                Ratio emails/leads : <span className="font-semibold text-gray-700">
                  {(stats.emails.total / stats.leads.total).toFixed(1)}
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Queue */}
        <Card className={!queueHealthy ? 'border-red-200 bg-red-50/30' : ''}>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Cpu className="h-4 w-4 text-gray-600" />
              Queue de travail
              {!queueHealthy && (
                <Badge variant="outline" className="text-xs text-red-700 border-red-200 ml-auto">
                  Attention
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <StatRow label="En attente" value={stats.queue.pending} icon={Clock} color="text-yellow-500" />
            <StatRow label="En traitement" value={stats.queue.processing} icon={Cpu} color="text-blue-500" />
            <StatRow
              label="Échoués"
              value={stats.queue.failed}
              icon={XCircle}
              color={stats.queue.failed > 0 ? 'text-red-500' : 'text-muted-foreground'}
            />
            <StatRow
              label="Morts (dead-letter)"
              value={stats.queue.dead}
              icon={Skull}
              color={stats.queue.dead > 0 ? 'text-red-600' : 'text-muted-foreground'}
              sub={stats.queue.dead > 0 ? 'Intervention manuelle requise' : undefined}
            />
          </CardContent>
        </Card>
      </div>

      {/* Users table */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-500" />
            Utilisateurs — activité par compte
            {users && users.length >= 200 && (
              <Badge variant="outline" className="text-xs ml-auto">200 plus récents</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {usersLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}
            </div>
          ) : usersError ? (
            <div className="py-8 text-center space-y-3">
              <AlertCircle className="h-8 w-8 text-red-400 mx-auto" />
              <p className="text-sm text-muted-foreground">Impossible de charger la liste des utilisateurs.</p>
              <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ['admin-users'] })}>
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                Réessayer
              </Button>
            </div>
          ) : !users || users.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Aucun utilisateur inscrit.</p>
          ) : (
            <div className="overflow-x-auto -mx-6 px-6">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b">
                    <th className="pb-2 font-medium">Utilisateur</th>
                    <th className="pb-2 font-medium">Plan</th>
                    <th className="pb-2 font-medium text-right">Leads</th>
                    <th className="pb-2 font-medium text-right">Audits</th>
                    <th className="pb-2 font-medium text-right">Emails</th>
                    <th className="pb-2 font-medium">Inscrit</th>
                    <th className="pb-2 font-medium">Dernière activité</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b last:border-0 hover:bg-gray-50/60">
                      <td className="py-2.5 pr-3">
                        <p className={`font-medium truncate max-w-[180px] ${u.isActive ? 'text-gray-900' : 'text-gray-400 line-through'}`} title={u.fullName}>
                          {u.fullName}
                        </p>
                        <p className="text-xs text-muted-foreground truncate max-w-[180px]" title={u.email}>{u.email}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${PLAN_COLORS[u.planType] ?? 'bg-gray-100 text-gray-700'}`}>
                          {u.planType}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium">{u.leadCount}</td>
                      <td className="py-2.5 pr-3 text-right font-medium">{u.auditCount}</td>
                      <td className="py-2.5 pr-3 text-right font-medium">{u.emailCount}</td>
                      <td className="py-2.5 pr-3 text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                        {relativeTime(u.lastActivityAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
