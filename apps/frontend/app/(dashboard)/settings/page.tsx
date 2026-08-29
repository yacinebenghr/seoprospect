'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import api from '@/lib/api';
import { useAuthStore } from '@/store';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/use-toast';
import { Separator } from '@/components/ui/separator';
import { Check, Zap, TrendingUp, Building2, User, Lock, Eye, EyeOff, ExternalLink, ArrowUpCircle, Server, Loader2, Trash2, AlertCircle, CreditCard, Settings2 } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useBilling, PLAN_ORDER } from '@/hooks/useBilling';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const profileSchema = z.object({
  fullName: z.string().min(2, 'Le nom doit contenir au moins 2 caractères'),
  email: z.string().email('Adresse email invalide'),
});
type ProfileForm = z.infer<typeof profileSchema>;

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Requis'),
  newPassword: z.string().min(8, 'Minimum 8 caractères'),
  confirmPassword: z.string().min(8, 'Minimum 8 caractères'),
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: 'Les mots de passe ne correspondent pas',
  path: ['confirmPassword'],
});
type PasswordForm = z.infer<typeof passwordSchema>;

const smtpSchema = z.object({
  smtpHost: z.string().min(1, 'Requis'),
  smtpPort: z.coerce.number().int().min(1).max(65535),
  smtpUser: z.string().min(1, 'Requis'),
  // Password is optional when updating an existing config (keep existing if left blank)
  smtpPass: z.string().optional(),
  smtpFrom: z.string().email('Email valide requis'),
});
type SmtpForm = z.infer<typeof smtpSchema>;

interface SmtpConfig {
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  smtpFrom: string | null;
}

interface DailyUsage {
  auditsToday: number;
  emailsToday: number;
  auditQuotaDaily: number;
  emailQuotaDaily: number;
  planType: string;
}

const PLANS = [
  {
    id: 'FREE',
    name: 'Free',
    price: '0€',
    color: 'border-gray-200',
    badge: 'bg-gray-100 text-gray-700',
    features: ['10 audits / jour', '30 emails / jour', '1 utilisateur', 'Découverte de leads', 'Messages IA'],
  },
  {
    id: 'STARTER',
    name: 'Starter',
    price: '49€',
    color: 'border-blue-200',
    badge: 'bg-blue-100 text-blue-700',
    features: ['50 audits / jour', '100 emails / jour', '1 utilisateur', 'Export PDF audits', 'SMTP personnalisé', 'Support prioritaire'],
  },
  {
    id: 'PRO',
    name: 'Pro',
    price: '99€',
    color: 'border-violet-200',
    badge: 'bg-violet-100 text-violet-700',
    features: ['200 audits / jour', '500 emails / jour', '3 utilisateurs', 'Templates personnalisés', 'A/B testing messages', 'Analytics avancées'],
  },
  {
    id: 'AGENCY',
    name: 'Agency',
    price: '249€',
    color: 'border-amber-200',
    badge: 'bg-amber-100 text-amber-700',
    features: ['Audits illimités', 'Emails illimités', '10 utilisateurs', 'White-label', 'API publique', 'Manager dashboard'],
  },
];

function UsageBar({ label, used, quota, color }: { label: string; used: number; quota: number; color: string }) {
  // Garde ÷0 : un quota à 0 (compte suspendu, plan custom) rendrait NaN%
  const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 100;
  const isHigh = pct >= 80;
  return (
    <div>
      <div className="flex justify-between text-sm mb-1.5">
        <span className="text-muted-foreground">{label}</span>
        <span className={`font-medium ${isHigh ? 'text-red-600' : 'text-gray-700'}`}>
          {used} / {quota}
        </span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${isHigh ? 'bg-red-500' : color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function SettingsContent() {
  const { user, setUser } = useAuthStore();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [upgradeTarget, setUpgradeTarget] = useState<typeof PLANS[number] | null>(null);
  const [confirmClearSmtp, setConfirmClearSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  // Stripe self-serve indisponible (clé non configurée côté backend) → fallback email
  const [stripeUnavailable, setStripeUnavailable] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  // Retour de Stripe Checkout (?upgrade=success|cancelled)
  useEffect(() => {
    const upgrade = searchParams.get('upgrade');
    if (!upgrade) return;
    if (upgrade === 'success') {
      const plan = searchParams.get('plan');
      toast({
        title: '🎉 Paiement confirmé',
        description: `Bienvenue sur le plan ${plan ?? 'supérieur'} ! Vos nouveaux quotas sont actifs (quelques secondes de délai possibles).`,
      });
      // Le webhook met à jour le plan côté serveur — on rafraîchit tout ce qui l'affiche
      queryClient.invalidateQueries({ queryKey: ['me'] });
      queryClient.invalidateQueries({ queryKey: ['daily-usage'] });
      queryClient.invalidateQueries({ queryKey: ['billing-subscription'] });
    } else if (upgrade === 'cancelled') {
      toast({
        title: 'Paiement annulé',
        description: 'Aucun montant n’a été débité. Vous pouvez réessayer à tout moment.',
      });
    }
    // Nettoie l'URL pour éviter de rejouer le toast au refresh
    router.replace('/settings');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Mutations Stripe partagées (aussi utilisées par le QuotaBanner du dashboard)
  const { startCheckout, checkoutPending, openPortal, portalPending } = useBilling({
    // Stripe pas encore configuré sur cette instance → fallback email
    onStripeUnavailable: () => setStripeUnavailable(true),
  });

  const { data: me, isLoading: meLoading } = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data } = await api.get('/auth/me');
      return data as { fullName: string; email: string; planType: string; auditQuotaDaily: number; emailQuotaDaily: number };
    },
  });

  const { data: smtpConfig, isLoading: smtpConfigLoading } = useQuery({
    queryKey: ['smtp-config'],
    queryFn: async (): Promise<SmtpConfig> => {
      const { data } = await api.get('/auth/smtp').catch(() => ({ data: { smtpHost: null, smtpPort: null, smtpUser: null, smtpFrom: null } }));
      return data;
    },
  });

  const {
    register: registerSmtp,
    handleSubmit: handleSmtpSubmit,
    formState: { errors: smtpErrors, isSubmitting: smtpSubmitting, isDirty: smtpDirty },
  } = useForm<SmtpForm>({
    resolver: zodResolver(smtpSchema),
    values: {
      smtpHost: smtpConfig?.smtpHost ?? '',
      smtpPort: smtpConfig?.smtpPort ?? 587,
      smtpUser: smtpConfig?.smtpUser ?? '',
      smtpPass: '',
      smtpFrom: smtpConfig?.smtpFrom ?? '',
    },
  });

  const { mutate: saveSmtp, isPending: smtpPending } = useMutation({
    mutationFn: async (data: SmtpForm) => {
      // Don't send an empty password — backend keeps the existing one
      const payload: Record<string, unknown> = {
        smtpHost: data.smtpHost,
        smtpPort: data.smtpPort,
        smtpUser: data.smtpUser,
        smtpFrom: data.smtpFrom,
      };
      if (data.smtpPass && data.smtpPass.trim().length > 0) {
        payload.smtpPass = data.smtpPass;
      }
      return api.patch('/auth/smtp', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['smtp-config'] });
      toast({ title: '✓ SMTP configuré', description: 'Vos emails seront envoyés via votre serveur SMTP.' });
    },
    onError: (err) => {
      const message = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string })?.message ?? 'Impossible de sauvegarder la config SMTP'
        : 'Impossible de sauvegarder la config SMTP';
      toast({ title: 'Erreur', description: message, variant: 'destructive' });
    },
  });

  const { mutate: clearSmtp, isPending: clearingSmtp } = useMutation({
    mutationFn: async () => api.patch('/auth/smtp', { smtpHost: null, smtpPort: null, smtpUser: null, smtpPass: null, smtpFrom: null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['smtp-config'] });
      toast({ title: 'SMTP désactivé', description: "Les emails seront envoyés via le serveur système." });
    },
    onError: () => toast({ title: 'Erreur', description: 'Impossible de désactiver le SMTP', variant: 'destructive' }),
  });

  const { data: usage, isLoading: usageLoading, isError: usageError } = useQuery({
    queryKey: ['daily-usage'],
    queryFn: async (): Promise<DailyUsage> => {
      const { data } = await api.get('/analytics/usage');
      return data;
    },
    refetchInterval: 60_000,
  });

  // Statut d'abonnement Stripe (date de renouvellement / fin d'accès après
  // annulation). Uniquement pour les plans payants.
  const { data: subscription } = useQuery({
    queryKey: ['billing-subscription'],
    queryFn: async (): Promise<{
      active: boolean;
      status: string | null;
      plan: string | null;
      cancelAtPeriodEnd: boolean;
      currentPeriodEnd: string | null;
      scheduledPlan: string | null;
    }> => (await api.get('/billing/subscription')).data,
    enabled: (usage?.planType ?? me?.planType ?? user?.planType ?? 'FREE') !== 'FREE',
    staleTime: 5 * 60_000,
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    values: { fullName: me?.fullName ?? '', email: me?.email ?? '' },
  });

  const {
    register: registerPwd,
    handleSubmit: handlePwdSubmit,
    reset: resetPwd,
    formState: { errors: pwdErrors, isSubmitting: pwdSubmitting },
  } = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
  });

  const { mutate: changePassword, isPending: pwdPending } = useMutation({
    mutationFn: async (data: PasswordForm) =>
      api.post('/auth/change-password', {
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
      }),
    onSuccess: () => {
      resetPwd();
      toast({ title: '✓ Mot de passe modifié' });
    },
    onError: (err) => {
      const message = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string })?.message ?? 'Impossible de modifier le mot de passe'
        : 'Impossible de modifier le mot de passe';
      toast({ title: 'Erreur', description: message, variant: 'destructive' });
    },
  });

  const { mutate: updateProfile, isPending: profilePending } = useMutation({
    mutationFn: async (
      data: ProfileForm,
    ): Promise<{ id: string; email: string; fullName: string; planType: string }> =>
      (await api.patch('/auth/me', data)).data,
    onSuccess: (data) => {
      // Keep the cached profile, the persisted auth store (sidebar, etc.) and the
      // form itself in sync immediately — without this the UI kept showing stale
      // name/email until a full reload even though the save actually worked.
      queryClient.setQueryData(['me'], (old: unknown) =>
        old && typeof old === 'object' ? { ...old, ...data } : data,
      );
      if (user) {
        setUser({ ...user, fullName: data.fullName, email: data.email });
      }
      toast({ title: '✓ Profil mis à jour' });
    },
    onError: (err) => {
      const message = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string })?.message ?? 'Impossible de mettre à jour le profil'
        : 'Impossible de mettre à jour le profil';
      toast({ title: 'Erreur', description: message, variant: 'destructive' });
    },
  });

  const currentPlan = usage?.planType ?? me?.planType ?? user?.planType ?? 'FREE';

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Paramètres</h1>
        <p className="text-muted-foreground text-sm mt-1">Gérez votre compte, votre abonnement et vos quotas</p>
      </div>

      {/* Profile */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><User className="h-4 w-4" />Profil</CardTitle>
          <CardDescription>Informations de votre compte</CardDescription>
        </CardHeader>
        <CardContent>
          {meLoading ? (
            // Sans ce skeleton, le formulaire s'affiche VIDE puis se remplit
            // d'un coup — l'utilisateur pouvait même soumettre pendant ce laps.
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
              <Skeleton className="h-8 w-28" />
            </div>
          ) : (
          <form onSubmit={handleSubmit((d) => updateProfile(d))} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="fullName">Nom complet</Label>
                <Input id="fullName" autoComplete="name" {...register('fullName')} />
                {errors.fullName && <p className="text-sm text-destructive">{errors.fullName.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" {...register('email')} />
                {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
              </div>
            </div>
            <Button type="submit" disabled={isSubmitting || profilePending} size="sm">
              {profilePending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
              {profilePending ? 'Sauvegarde…' : 'Sauvegarder'}
            </Button>
          </form>
          )}
        </CardContent>
      </Card>

      {/* Password change */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Lock className="h-4 w-4" />Changer le mot de passe</CardTitle>
          <CardDescription>Utilisez un mot de passe fort d'au moins 8 caractères</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePwdSubmit((d) => changePassword(d))} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="currentPassword">Mot de passe actuel</Label>
              <div className="relative">
                <Input
                  id="currentPassword"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  {...registerPwd('currentPassword')}
                  className="pr-10"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  aria-pressed={showCurrent}
                  tabIndex={-1}
                >
                  {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {pwdErrors.currentPassword && <p className="text-sm text-destructive">{pwdErrors.currentPassword.message}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="newPassword">Nouveau mot de passe</Label>
                <div className="relative">
                  <Input
                    id="newPassword"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    {...registerPwd('newPassword')}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Masquer le nouveau mot de passe' : 'Afficher le nouveau mot de passe'}
                    aria-pressed={showNew}
                    tabIndex={-1}
                  >
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {pwdErrors.newPassword && <p className="text-sm text-destructive">{pwdErrors.newPassword.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmer</Label>
                <div className="relative">
                  <Input
                    id="confirmPassword"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    {...registerPwd('confirmPassword')}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Masquer la confirmation du mot de passe' : 'Afficher la confirmation du mot de passe'}
                    aria-pressed={showConfirm}
                    tabIndex={-1}
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {pwdErrors.confirmPassword && <p className="text-sm text-destructive">{pwdErrors.confirmPassword.message}</p>}
              </div>
            </div>
            <Button type="submit" disabled={pwdSubmitting || pwdPending} size="sm">
              {pwdPending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
              {pwdPending ? 'Modification…' : 'Modifier le mot de passe'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Usage today */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="flex items-center gap-2"><TrendingUp className="h-4 w-4" />Utilisation aujourd'hui</CardTitle>
              <CardDescription>Quotas réinitialisés chaque jour à minuit</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge className={PLANS.find(p => p.id === currentPlan)?.badge ?? 'bg-gray-100 text-gray-700'}>
                {currentPlan}
              </Badge>
              {currentPlan !== 'FREE' && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={portalPending}
                  onClick={() => openPortal()}
                >
                  {portalPending
                    ? <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    : <Settings2 className="h-3 w-3 mr-1" />}
                  Gérer mon abonnement
                </Button>
              )}
            </div>
          </div>
          {subscription?.currentPeriodEnd && (
            subscription.cancelAtPeriodEnd ? (
              <div className="flex items-center gap-2 mt-3 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Abonnement annulé — vous conservez l'accès {currentPlan} jusqu'au{' '}
                  <span className="font-semibold">
                    {new Date(subscription.currentPeriodEnd).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                  , puis votre compte repassera en plan FREE.
                </span>
              </div>
            ) : subscription.scheduledPlan ? (
              <div className="flex items-center gap-2 mt-3 p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                <span>
                  Changement programmé — votre abonnement passera au plan{' '}
                  <span className="font-semibold">{subscription.scheduledPlan}</span> le{' '}
                  <span className="font-semibold">
                    {new Date(subscription.currentPeriodEnd).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                  . Vous conservez les capacités {currentPlan} jusqu'à cette date.
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground mt-2">
                Renouvellement automatique le{' '}
                {new Date(subscription.currentPeriodEnd).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.
              </p>
            )
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          {usageLoading ? (
            <>
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </>
          ) : usageError ? (
            // Ne jamais afficher « 0 / 10 » quand la consommation est inconnue :
            // l'utilisateur croirait son quota intact alors qu'il est peut-être épuisé.
            <div className="flex items-center gap-3 p-3 bg-gray-50 border rounded-lg text-sm text-muted-foreground">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">Consommation indisponible pour le moment.</span>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs shrink-0"
                onClick={() => queryClient.invalidateQueries({ queryKey: ['daily-usage'] })}
              >
                Réessayer
              </Button>
            </div>
          ) : (
            <>
          <UsageBar
            label="Audits SEO"
            used={usage?.auditsToday ?? 0}
            quota={usage?.auditQuotaDaily ?? me?.auditQuotaDaily ?? 10}
            color="bg-violet-500"
          />
          <UsageBar
            label="Emails envoyés"
            used={usage?.emailsToday ?? 0}
            quota={usage?.emailQuotaDaily ?? me?.emailQuotaDaily ?? 30}
            color="bg-blue-500"
          />
          {(() => {
            const auditUsed = usage?.auditsToday ?? 0;
            const auditQuota = usage?.auditQuotaDaily ?? me?.auditQuotaDaily ?? 10;
            const emailUsed = usage?.emailsToday ?? 0;
            const emailQuota = usage?.emailQuotaDaily ?? me?.emailQuotaDaily ?? 30;
            const auditExhausted = auditUsed >= auditQuota;
            const emailExhausted = emailUsed >= emailQuota;
            const auditCritical = auditUsed >= auditQuota * 0.8;
            const emailCritical = emailUsed >= emailQuota * 0.8;
            if (auditExhausted || emailExhausted) {
              return (
                <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                  <div>
                    <p className="font-medium text-red-900 mb-1">
                      Quota épuisé — {[auditExhausted && 'audits', emailExhausted && 'emails'].filter(Boolean).join(' et ')} bloqué{(auditExhausted && emailExhausted) ? 's' : ''}
                    </p>
                    <p className="text-xs mb-2">Vous avez atteint votre limite quotidienne. Les nouvelles opérations sont bloquées jusqu'à minuit ou si vous upgradez.</p>
                    <Button
                      size="sm"
                      className="h-7 text-xs bg-red-600 hover:bg-red-700 text-white"
                      onClick={() => { const el = document.getElementById('plans-section'); el?.scrollIntoView({ behavior: 'smooth' }); }}
                    >
                      <Zap className="h-3 w-3 mr-1" />
                      Voir les plans
                    </Button>
                  </div>
                </div>
              );
            }
            if (auditCritical || emailCritical) {
              return (
                <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                  <Zap className="h-4 w-4 shrink-0 text-amber-600" />
                  <div className="flex-1">
                    Vous approchez de votre quota quotidien. Upgradez pour continuer sans interruption.
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 shrink-0"
                    onClick={() => { const el = document.getElementById('plans-section'); el?.scrollIntoView({ behavior: 'smooth' }); }}
                  >
                    Upgrader
                  </Button>
                </div>
              );
            }
            return null;
          })()}
            </>
          )}
        </CardContent>
      </Card>

      {/* Custom SMTP */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2"><Server className="h-4 w-4" />SMTP personnalisé</CardTitle>
              <CardDescription>
                Envoyez vos emails depuis votre propre domaine pour améliorer la délivrabilité.
                {smtpConfig?.smtpHost
                  ? <span className="ml-2 text-green-600 font-medium">✓ Actif — {smtpConfig.smtpHost}</span>
                  : <span className="ml-2 text-muted-foreground">Non configuré (utilise le serveur système)</span>}
              </CardDescription>
            </div>
            {smtpConfig?.smtpHost && (
              <Button
                variant="ghost"
                size="sm"
                className="text-red-500 hover:text-red-700 shrink-0"
                onClick={() => setConfirmClearSmtp(true)}
                disabled={clearingSmtp}
              >
                {clearingSmtp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5 mr-1" />}
                Désactiver
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {smtpConfigLoading ? (
            // Même garde que la card Profil ci-dessus : sans skeleton, ce formulaire
            // s'affiche vide (hôte/port/utilisateur) puis se remplit d'un coup dès que
            // GET /auth/smtp répond — un utilisateur avec un SMTP déjà configuré verrait
            // brièvement des champs vides et pourrait croire sa config perdue, ou pire,
            // soumettre un formulaire vide pendant ce court laps.
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
              <Skeleton className="h-10" />
              <Skeleton className="h-8 w-40" />
            </div>
          ) : (
          <form onSubmit={handleSmtpSubmit((d) => saveSmtp(d))} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="smtpHost">Serveur SMTP</Label>
                <Input id="smtpHost" placeholder="smtp.votre-domaine.com" {...registerSmtp('smtpHost')} />
                {smtpErrors.smtpHost && <p className="text-xs text-destructive">{smtpErrors.smtpHost.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="smtpPort">Port</Label>
                <Input id="smtpPort" type="number" placeholder="587" {...registerSmtp('smtpPort')} />
                {smtpErrors.smtpPort && <p className="text-xs text-destructive">{smtpErrors.smtpPort.message}</p>}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="smtpUser">Utilisateur SMTP</Label>
                <Input id="smtpUser" placeholder="noreply@votre-domaine.com" {...registerSmtp('smtpUser')} />
                {smtpErrors.smtpUser && <p className="text-xs text-destructive">{smtpErrors.smtpUser.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="smtpPass">Mot de passe SMTP</Label>
                <div className="relative">
                  <Input
                    id="smtpPass"
                    type={showSmtpPass ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder={smtpConfig?.smtpHost ? 'Laissez vide pour conserver le mot de passe actuel' : 'Mot de passe SMTP…'}
                    {...registerSmtp('smtpPass')}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowSmtpPass((v) => !v)}
                    aria-label={showSmtpPass ? 'Masquer le mot de passe SMTP' : 'Afficher le mot de passe SMTP'}
                    aria-pressed={showSmtpPass}
                    tabIndex={-1}
                  >
                    {showSmtpPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {smtpErrors.smtpPass && <p className="text-xs text-destructive">{smtpErrors.smtpPass.message}</p>}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="smtpFrom">Email expéditeur (From)</Label>
              <Input id="smtpFrom" placeholder="Votre Agence <contact@votre-domaine.com>" {...registerSmtp('smtpFrom')} />
              {smtpErrors.smtpFrom && <p className="text-xs text-destructive">{smtpErrors.smtpFrom.message}</p>}
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <Button type="submit" disabled={smtpSubmitting || smtpPending} size="sm">
                {smtpPending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
                {smtpConfig?.smtpHost ? 'Mettre à jour le SMTP' : 'Configurer le SMTP'}
              </Button>
              {smtpConfig?.smtpHost && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={testingSmtp || smtpDirty}
                  title={smtpDirty ? 'Sauvegardez vos modifications avant de tester — le test vérifie la configuration enregistrée, pas ce qui est saisi dans le formulaire.' : undefined}
                  onClick={async () => {
                    setTestingSmtp(true);
                    try {
                      const { data } = await api.post('/auth/smtp/test');
                      toast({ title: '✓ SMTP fonctionnel', description: data.message });
                    } catch (err) {
                      const msg = axios.isAxiosError(err)
                        ? (err.response?.data as { message?: string })?.message ?? 'Test échoué'
                        : 'Test échoué';
                      toast({ title: 'Connexion SMTP échouée', description: msg, variant: 'destructive' });
                    } finally {
                      setTestingSmtp(false);
                    }
                  }}
                >
                  {testingSmtp ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
                  Tester la connexion
                </Button>
              )}
              <p className="text-xs text-muted-foreground">
                {smtpConfig?.smtpHost && smtpDirty
                  ? 'Sauvegardez vos modifications pour pouvoir tester la nouvelle configuration.'
                  : 'Port recommandé : 587 (TLS) ou 465 (SSL)'}
              </p>
            </div>
          </form>
          )}
        </CardContent>
      </Card>

      {/* Plan comparison */}
      <Card id="plans-section">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Building2 className="h-4 w-4" />Plans disponibles</CardTitle>
          <CardDescription>Choisissez le plan adapté à votre volume d'activité</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {PLANS.map((plan) => {
              const isCurrent = plan.id === currentPlan;
              return (
                <div
                  key={plan.id}
                  className={`relative rounded-xl border-2 p-4 transition-all ${plan.color} ${isCurrent ? 'ring-2 ring-primary ring-offset-2' : ''}`}
                >
                  {isCurrent && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[10px] font-bold bg-primary text-white px-2 py-0.5 rounded-full whitespace-nowrap">
                      Votre plan
                    </span>
                  )}
                  <div className="mb-3">
                    <p className="font-bold text-sm">{plan.name}</p>
                    <p className="text-2xl font-black mt-1">
                      {plan.price}
                      {plan.price !== '0€' && <span className="text-xs font-normal text-muted-foreground">/mois</span>}
                    </p>
                  </div>
                  <Separator className="mb-3" />
                  <ul className="space-y-1.5 mb-4">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                        <Check className="h-3 w-3 text-green-500 mt-0.5 shrink-0" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  {!isCurrent && (
                    <Button
                      size="sm"
                      className="w-full text-xs"
                      variant={plan.id === 'FREE' ? 'outline' : 'default'}
                      onClick={() => setUpgradeTarget(plan)}
                    >
                      {plan.id === 'FREE' ? (
                        'Downgrade'
                      ) : PLAN_ORDER.indexOf(plan.id as typeof PLAN_ORDER[number]) >
                        PLAN_ORDER.indexOf(currentPlan as typeof PLAN_ORDER[number]) ? (
                        <><ArrowUpCircle className="h-3 w-3 mr-1" />Upgrader</>
                      ) : (
                        // Plan payant inférieur au plan courant : ce n'est pas
                        // un upgrade, ne pas le vendre comme tel.
                        'Choisir ce plan'
                      )}
                    </Button>
                  )}
                  {isCurrent && (
                    <Button size="sm" className="w-full text-xs" variant="outline" disabled>
                      Plan actuel
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Confirm clear SMTP */}
      <AlertDialog open={confirmClearSmtp} onOpenChange={setConfirmClearSmtp}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Désactiver le SMTP personnalisé ?</AlertDialogTitle>
            <AlertDialogDescription>
              Votre configuration SMTP actuelle ({smtpConfig?.smtpHost}) sera supprimée.
              Les emails seront de nouveau envoyés via le serveur système.
              Cette action est réversible — vous pouvez reconfigurer le SMTP à tout moment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => { setConfirmClearSmtp(false); clearSmtp(); }}
            >
              Désactiver le SMTP
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Upgrade modal */}
      <Dialog open={!!upgradeTarget} onOpenChange={(o) => { if (!o) { setUpgradeTarget(null); setStripeUnavailable(false); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowUpCircle className="h-5 w-5 text-violet-600" />
              {upgradeTarget?.id === 'FREE'
                ? 'Passer au plan Free'
                : upgradeTarget &&
                  PLAN_ORDER.indexOf(upgradeTarget.id as typeof PLAN_ORDER[number]) <
                    PLAN_ORDER.indexOf(currentPlan as typeof PLAN_ORDER[number])
                ? `Passer au plan ${upgradeTarget.name}`
                : `Upgrader vers ${upgradeTarget?.name}`}
            </DialogTitle>
            <DialogDescription>
              {upgradeTarget?.id === 'FREE'
                ? 'Vous souhaitez revenir au plan gratuit. Vos données seront conservées.'
                : upgradeTarget &&
                  PLAN_ORDER.indexOf(upgradeTarget.id as typeof PLAN_ORDER[number]) <
                    PLAN_ORDER.indexOf(currentPlan as typeof PLAN_ORDER[number])
                ? `Passez au plan ${upgradeTarget.name} à ${upgradeTarget.price}/mois. Vos données seront conservées, seuls vos quotas journaliers changent.`
                : `Passez au plan ${upgradeTarget?.name} à ${upgradeTarget?.price}/mois pour débloquer plus de capacités.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {upgradeTarget && upgradeTarget.id !== 'FREE' && (
              <div className="p-3 bg-violet-50 border border-violet-100 rounded-lg">
                <p className="text-sm font-semibold text-violet-800 mb-2">Inclus dans {upgradeTarget.name} :</p>
                <ul className="space-y-1">
                  {upgradeTarget.features.map((f) => (
                    <li key={f} className="flex items-center gap-2 text-xs text-violet-700">
                      <Check className="h-3 w-3 text-violet-500 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {upgradeTarget?.id === 'FREE' ? (
              /* Downgrade : géré via le portail Stripe (annulation d'abonnement) */
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Pour revenir au plan gratuit, annulez votre abonnement depuis le portail de facturation.
                  Votre plan restera actif jusqu'à la fin de la période payée.
                </p>
                <Button
                  className="w-full"
                  disabled={portalPending}
                  onClick={() => openPortal()}
                >
                  {portalPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Settings2 className="h-4 w-4 mr-2" />}
                  Ouvrir le portail de facturation
                </Button>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setUpgradeTarget(null)}>
                  Annuler
                </Button>
              </div>
            ) : stripeUnavailable ? (
              /* Fallback : Stripe non configuré sur cette instance */
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Le paiement en ligne n'est pas disponible pour le moment. Pour upgrader, contactez-nous :
                </p>
                <a
                  href={`mailto:billing@seoprospect.io?subject=Upgrade vers ${upgradeTarget?.name}&body=Bonjour, je souhaite upgrader mon compte vers le plan ${upgradeTarget?.name} (${upgradeTarget?.price}/mois).`}
                  className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  <ExternalLink className="h-4 w-4" />
                  Nous contacter par email
                </a>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setUpgradeTarget(null)}>
                  Annuler
                </Button>
                <p className="text-[11px] text-muted-foreground text-center">
                  Réponse sous 24h ouvrées · Activation immédiate après paiement
                </p>
              </div>
            ) : currentPlan !== 'FREE' ? (
              /* Abonné existant : le changement de plan passe par le portail
                 Stripe (prorata automatique). Un nouveau Checkout créerait un
                 SECOND abonnement — double facturation (guard aussi côté backend). */
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Vous avez déjà un abonnement {currentPlan}. Le changement de plan
                  s'effectue depuis le portail de facturation — Stripe applique
                  automatiquement le prorata, sans double facturation.
                </p>
                <Button
                  className="w-full"
                  disabled={portalPending}
                  onClick={() => openPortal()}
                >
                  {portalPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Settings2 className="h-4 w-4 mr-2" />}
                  Changer de plan via le portail
                </Button>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setUpgradeTarget(null)}>
                  Annuler
                </Button>
                <p className="text-[11px] text-muted-foreground text-center">
                  Paiement sécurisé via Stripe · Prorata appliqué automatiquement
                </p>
              </div>
            ) : (
              /* Chemin principal : Stripe Checkout */
              <div className="flex flex-col gap-2">
                <Button
                  className="w-full bg-violet-600 hover:bg-violet-700"
                  disabled={checkoutPending}
                  onClick={() => upgradeTarget && startCheckout(upgradeTarget.id)}
                >
                  {checkoutPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CreditCard className="h-4 w-4 mr-2" />}
                  {checkoutPending ? 'Redirection vers le paiement…' : `Payer ${upgradeTarget?.price}/mois par carte`}
                </Button>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setUpgradeTarget(null)}>
                  Annuler
                </Button>
                <p className="text-[11px] text-muted-foreground text-center">
                  Paiement sécurisé via Stripe · Sans engagement, annulable à tout moment
                </p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// useSearchParams (retour de Stripe Checkout `?upgrade=…`) exige une frontière
// Suspense au build (prerender statique) — même pattern que /login et /signup.
// Sans elle, `next build` échoue avec missing-suspense-with-csr-bailout.
export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsContent />
    </Suspense>
  );
}
