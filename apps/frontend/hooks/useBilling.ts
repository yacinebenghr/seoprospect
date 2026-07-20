'use client';

import { useMutation } from '@tanstack/react-query';
import axios from 'axios';
import api from '@/lib/api';
import { useToast } from '@/components/ui/use-toast';

/** Ordre des plans — utilisé pour calculer le plan cible d'un upgrade en 1 clic. */
export const PLAN_ORDER = ['FREE', 'STARTER', 'PRO', 'AGENCY'] as const;
export type PlanId = (typeof PLAN_ORDER)[number];
export type PaidPlanId = Exclude<PlanId, 'FREE'>;

/**
 * Plan payant immédiatement supérieur au plan courant.
 * FREE → STARTER, STARTER → PRO, PRO → AGENCY, AGENCY → null (déjà au max).
 * Plan inconnu → STARTER (comportement sûr pour un nouvel utilisateur).
 */
export function nextPlan(current: string | undefined): PaidPlanId | null {
  const idx = PLAN_ORDER.indexOf((current ?? 'FREE') as PlanId);
  if (idx === -1) return 'STARTER';
  const next = PLAN_ORDER[idx + 1];
  return next && next !== 'FREE' ? next : null;
}

/** Extrait le message d'erreur FR renvoyé par le backend (sinon fallback). */
function serverMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string | string[] })?.message;
    if (Array.isArray(msg)) return msg[0] ?? fallback;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return fallback;
}

interface UseBillingOptions {
  /**
   * Appelé quand Stripe n'est pas configuré côté backend
   * ("paiement pas encore activé/disponible"). Permet à chaque écran de
   * choisir son fallback : dialog mailto (Settings), redirection plans (Dashboard).
   */
  onStripeUnavailable?: () => void;
}

/**
 * Mutations de facturation partagées (Stripe Checkout + portail client).
 * Utilisé par la page Settings et par le QuotaBanner du dashboard — une seule
 * implémentation de la gestion d'erreur et de la redirection.
 */
export function useBilling(options?: UseBillingOptions) {
  const { toast } = useToast();

  const checkout = useMutation({
    mutationFn: async (plan: string): Promise<{ url: string }> =>
      (await api.post('/billing/checkout', { plan })).data,
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (err) => {
      const message = serverMessage(err, 'Impossible de démarrer le paiement');
      if (
        (message.includes('pas encore activé') || message.includes('pas encore disponible')) &&
        options?.onStripeUnavailable
      ) {
        options.onStripeUnavailable();
        return;
      }
      toast({ title: 'Erreur', description: message, variant: 'destructive' });
    },
  });

  const portal = useMutation({
    mutationFn: async (): Promise<{ url: string }> => (await api.post('/billing/portal')).data,
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (err) => {
      toast({
        title: 'Erreur',
        description: serverMessage(err, "Impossible d'ouvrir le portail de facturation"),
        variant: 'destructive',
      });
    },
  });

  return {
    startCheckout: checkout.mutate,
    checkoutPending: checkout.isPending,
    openPortal: portal.mutate,
    portalPending: portal.isPending,
  };
}
