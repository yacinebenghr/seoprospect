'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Users,
  Columns,
  Clock,
  Settings,
  LogOut,
  Search,
  Zap,
  BarChart3,
  ArrowUpCircle,
  ScanLine,
  Mail,
  BellRing,
  ShieldAlert,
  Loader2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { useRealtime } from '@/hooks/useRealtime';
import { useBilling } from '@/hooks/useBilling';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

const navLinks = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/discover', label: 'Découvrir', icon: Search, highlight: true },
  { href: '/leads', label: 'Leads', icon: Users },
  { href: '/pipeline', label: 'Pipeline', icon: Columns },
  { href: '/followups', label: 'Relances', icon: Clock },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/settings', label: 'Paramètres', icon: Settings },
  { href: '/admin', label: 'Admin', icon: ShieldAlert, adminOnly: true },
];

const PLAN_BADGE: Record<string, string> = {
  FREE: 'bg-gray-100 text-gray-600',
  STARTER: 'bg-blue-100 text-blue-700',
  PRO: 'bg-violet-100 text-violet-700',
  AGENCY: 'bg-amber-100 text-amber-700',
};

export function Sidebar({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const { user, clearAuth } = useAuthStore();
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [auditBadge, setAuditBadge] = useState(0);
  const seenNotifications = useRef(new Set<string>());

  // Checkout Stripe en 1 clic depuis la sidebar ; si Stripe n'est pas configuré
  // sur cette instance, on retombe sur la page de comparaison des plans.
  const { startCheckout, checkoutPending } = useBilling({
    onStripeUnavailable: () => router.push('/settings#plans-section'),
  });

  // Real-time audit completion/failure notifications
  const notification = useRealtime();

  useEffect(() => {
    if (!notification) return;

    // ── Un lead a répondu — l'événement le plus précieux du produit ──────────
    if (notification.type === 'lead-replied') {
      const payload = notification.payload as { id?: string; companyName?: string };
      const notifKey = `replied-${payload.id}`;
      if (seenNotifications.current.has(notifKey)) return;
      seenNotifications.current.add(notifKey);

      toast({
        title: '🎉 Réponse reçue !',
        description: payload.companyName
          ? `${payload.companyName} a répondu à votre email. Contactez-le rapidement.`
          : 'Un prospect a répondu à votre email. Contactez-le rapidement.',
      });
      // Le passage en REPLIED annule aussi les relances planifiées côté backend
      // → resynchroniser Kanban, listes, fiche lead, relances et dashboard.
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['lead'] });
      queryClient.invalidateQueries({ queryKey: ['followups'] });
      queryClient.invalidateQueries({ queryKey: ['followups-due'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      return;
    }

    if (notification.type !== 'audit-update') return;

    const payload = notification.payload as { id?: string; status?: string; lead_id?: string };
    const notifKey = `${payload.id}-${payload.status}`;
    if (seenNotifications.current.has(notifKey)) return;
    seenNotifications.current.add(notifKey);

    if (payload.status === 'DONE') {
      setAuditBadge((n) => n + 1);
      toast({
        title: '✓ Audit terminé',
        description: 'Un audit SEO vient de se terminer. Consultez le rapport pour générer votre email.',
      });
      // Invalidate leads + audit queries so the UI refreshes automatically.
      // Un audit terminé fait aussi passer le lead en AUDIT_READY côté backend
      // → le Kanban et la fiche lead doivent se resynchroniser. Le dashboard
      // (« Audits réalisés », leads récents) doit suivre lui aussi.
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['lead-audits'] });
      queryClient.invalidateQueries({ queryKey: ['latest-audit'] });
      queryClient.invalidateQueries({ queryKey: ['kanban'] });
      queryClient.invalidateQueries({ queryKey: ['lead'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['recent-leads'] });
    } else if (payload.status === 'FAILED') {
      toast({
        title: 'Audit échoué',
        description: 'Un audit n\'a pas pu se terminer. Réessayez depuis la fiche du lead.',
        variant: 'destructive',
      });
      // Sans invalidation, la liste des leads et la fiche gardent le chip
      // « Audit en cours » alors que l'audit est FAILED — l'utilisateur ne
      // voit le bouton « Relancer » qu'après un refresh manuel.
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['lead-audits'] });
      queryClient.invalidateQueries({ queryKey: ['latest-audit'] });
      queryClient.invalidateQueries({ queryKey: ['lead'] });
    }
  }, [notification, toast, queryClient]);

  const { data: usage } = useQuery({
    queryKey: ['daily-usage'],
    queryFn: async () => {
      const { data } = await api.get('/analytics/usage');
      return data as {
        auditsToday: number;
        auditQuotaDaily: number;
        emailsToday: number;
        emailQuotaDaily: number;
        planType: string;
      };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  // Statut admin : même source de vérité que l'AdminGuard backend (ADMIN_EMAILS),
  // exposée via GET /auth/me. L'ancienne heuristique `email.includes('admin')`
  // cachait le lien aux vrais admins et l'affichait à des non-admins (403).
  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data } = await api.get('/auth/me');
      return data as { fullName: string; email: string; planType: string; isAdmin?: boolean };
    },
    staleTime: 5 * 60_000,
  });

  const planType = usage?.planType ?? user?.planType ?? 'FREE';
  const isFreePlan = planType === 'FREE';
  const isAdmin = me?.isAdmin === true || user?.isAdmin === true;

  // Clear the audit badge once the user lands on the leads page
  useEffect(() => {
    if (pathname === '/leads' && auditBadge > 0) {
      setAuditBadge(0);
    }
  }, [pathname, auditBadge]);

  const handleLogout = () => {
    // Le logout est une navigation client-side (router.push, pas de rechargement
    // complet) : le QueryClient (créé une seule fois dans <Providers>) survit à
    // la déconnexion. Sans purge, un second compte se connectant sur le même
    // onglet (poste partagé en agence) verrait pendant jusqu'à 60s (staleTime)
    // les données en cache du compte précédent — leads, kanban, dashboard, quotas,
    // panel admin — servies telles quelles avant même le premier refetch. Même
    // famille de bug que la fuite des canaux realtime non scopés corrigée le
    // 22/07 (P0-A), mais ici via le cache React Query plutôt que Supabase.
    queryClient.clear();
    clearAuth();
    router.push('/login');
  };

  return (
    <aside className="w-56 shrink-0 bg-white border-r flex flex-col h-full">
      {/* Brand */}
      <div className="p-4 border-b flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0">
          <Zap className="h-3.5 w-3.5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-sm font-bold text-gray-900 leading-none">SEOProspect</h1>
          <p className="text-[10px] text-muted-foreground leading-none mt-0.5">IA Prospecting</p>
        </div>
        {/* Fermeture du drawer — visible uniquement sur mobile */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le menu de navigation"
            className="lg:hidden p-1.5 -mr-1 rounded-md text-gray-500 hover:bg-accent shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {navLinks.map(({ href, label, icon: Icon, highlight, adminOnly }) => {
          // Backend enforces the real check (AdminGuard); this mirrors it in the UI.
          if (adminOnly && !isAdmin) return null;

          const isActive = pathname === href || (href !== '/dashboard' && pathname.startsWith(href));
          const isLeads = href === '/leads';
          return (
            <Link key={href} href={href}>
              <div
                className={cn(
                  'flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-all duration-150',
                  isActive
                    ? 'bg-primary text-primary-foreground font-medium'
                    : highlight
                    ? 'text-blue-600 hover:bg-blue-50 font-medium'
                    : adminOnly
                    ? 'text-orange-600 hover:bg-orange-50 font-medium'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {isLeads && auditBadge > 0 && !isActive && (
                  <span className="flex items-center gap-0.5 text-[9px] font-bold bg-violet-600 text-white px-1.5 py-0.5 rounded-full animate-pulse">
                    <BellRing className="h-2.5 w-2.5" />
                    {auditBadge}
                  </span>
                )}
                {highlight && !isActive && (
                  <span className="text-[9px] font-semibold bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded-full">
                    IA
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </nav>

      {/* Daily quota mini-widget */}
      {usage && (
        <div className="px-3 pb-2">
          <div className="space-y-2 p-2.5 rounded-lg bg-gray-50 border border-gray-100">
            <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Quota du jour</p>

            {/* Audits */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <ScanLine className="h-3 w-3" /> Audits
                </span>
                <span className={`text-[11px] font-semibold ${
                  usage.auditsToday >= usage.auditQuotaDaily ? 'text-red-600' :
                  usage.auditsToday >= usage.auditQuotaDaily * 0.8 ? 'text-orange-500' :
                  'text-gray-700'
                }`}>
                  {usage.auditsToday}/{usage.auditQuotaDaily}
                </span>
              </div>
              <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usage.auditsToday >= usage.auditQuotaDaily ? 'bg-red-500' :
                    usage.auditsToday >= usage.auditQuotaDaily * 0.8 ? 'bg-orange-400' :
                    'bg-violet-500'
                  }`}
                  style={{
                    // Garde ÷0 : un quota à 0 (compte suspendu, plan custom) rendrait
                    // `width: NaN%` (valeur CSS invalide, ignorée par le navigateur) —
                    // même garde que UsageBar dans settings/page.tsx.
                    width: `${usage.auditQuotaDaily > 0 ? Math.min(100, Math.round((usage.auditsToday / usage.auditQuotaDaily) * 100)) : 100}%`,
                  }}
                />
              </div>
            </div>

            {/* Emails */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Mail className="h-3 w-3" /> Emails
                </span>
                <span className={`text-[11px] font-semibold ${
                  usage.emailsToday >= usage.emailQuotaDaily ? 'text-red-600' :
                  usage.emailsToday >= usage.emailQuotaDaily * 0.8 ? 'text-orange-500' :
                  'text-gray-700'
                }`}>
                  {usage.emailsToday}/{usage.emailQuotaDaily}
                </span>
              </div>
              <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usage.emailsToday >= usage.emailQuotaDaily ? 'bg-red-500' :
                    usage.emailsToday >= usage.emailQuotaDaily * 0.8 ? 'bg-orange-400' :
                    'bg-blue-500'
                  }`}
                  style={{
                    // Garde ÷0 : même raison que la barre Audits ci-dessus.
                    width: `${usage.emailQuotaDaily > 0 ? Math.min(100, Math.round((usage.emailsToday / usage.emailQuotaDaily) * 100)) : 100}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade CTA for free plan — checkout Stripe direct, fallback page plans */}
      {isFreePlan && (
        <div className="px-3 pb-2">
          <div className="bg-gradient-to-br from-blue-50 to-violet-50 border border-blue-100 rounded-lg p-3">
            <p className="text-xs font-semibold text-gray-800 mb-0.5">Passez à Starter</p>
            <p className="text-[11px] text-muted-foreground mb-2">5× plus d'audits, 3× plus d'emails par jour</p>
            <Button
              size="sm"
              className="w-full h-7 text-xs"
              onClick={() => startCheckout('STARTER')}
              disabled={checkoutPending}
            >
              {checkoutPending ? (
                <><Loader2 className="h-3 w-3 mr-1 animate-spin" />Redirection…</>
              ) : (
                <><ArrowUpCircle className="h-3 w-3 mr-1" />Passer à Starter</>
              )}
            </Button>
            <Link
              href="/settings#plans-section"
              className="block text-center text-[10px] text-blue-600 hover:underline mt-1.5"
            >
              Comparer les plans
            </Link>
          </div>
        </div>
      )}

      <div className="p-3 border-t">
        {user && (
          <div className="mb-2 px-3 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{user.fullName}</p>
              <p className="text-xs text-muted-foreground truncate">{user.email}</p>
            </div>
            <Badge className={`text-[10px] px-1.5 py-0.5 shrink-0 ml-1 ${PLAN_BADGE[planType] ?? PLAN_BADGE.FREE}`}>
              {planType}
            </Badge>
          </div>
        )}
        <Button variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={handleLogout}>
          <LogOut className="h-4 w-4 mr-2" />
          Déconnexion
        </Button>
      </div>
    </aside>
  );
}
