'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Button } from '@/components/ui/button';
import { LEGAL_ROUTES } from '@/lib/legal';
import { AlertCircle, CheckCircle2, Loader2, MailX, RefreshCw, Zap } from 'lucide-react';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** Miroir de `UnsubscribeTarget` côté backend. */
interface UnsubscribeTarget {
  email: string;
  senderName: string;
  alreadyUnsubscribed: boolean;
}

/** Miroir de `UnsubscribeResult` côté backend. */
interface UnsubscribeResult {
  email: string;
  senderName: string;
  newlyUnsubscribed: boolean;
  cancelledFollowUps: number;
}

/**
 * Page de désinscription — publique, sans authentification.
 *
 * Elle s'adresse à quelqu'un qui n'est pas client, n'a rien demandé, et veut
 * que ça s'arrête. Trois principes en découlent, et expliquent les choix
 * ci-dessous :
 *   - un seul clic, aucun champ obligatoire, aucune question préalable ;
 *   - la désinscription est un POST déclenché par le destinataire, jamais un
 *     effet de bord du chargement de la page (un antivirus qui pré-charge les
 *     liens d'un email ne doit pas décider à sa place) ;
 *   - le ton reste sobre : ni culpabilisation, ni tentative de rétention.
 *
 * Le pied de page des emails pointe ici, et l'en-tête `List-Unsubscribe-Post`
 * pointe sur la même URL en POST — le bouton natif de Gmail court-circuite donc
 * cette page et n'a pas besoin qu'elle s'affiche.
 */
export default function UnsubscribePage() {
  const { token } = useParams<{ token: string }>();
  const [reason, setReason] = useState('');

  const {
    data: target,
    isLoading,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['unsubscribe', token],
    queryFn: async (): Promise<UnsubscribeTarget> => {
      const { data } = await axios.get(`${BACKEND_URL}/unsubscribe/${token}`);
      return data;
    },
    enabled: !!token,
    retry: false,
  });

  const mutation = useMutation({
    mutationFn: async (): Promise<UnsubscribeResult> => {
      const { data } = await axios.post(`${BACKEND_URL}/unsubscribe/${token}`, {
        reason: reason.trim() || undefined,
      });
      return data;
    },
  });

  if (isLoading) {
    return (
      <Shell>
        <Loader2 className="h-8 w-8 text-violet-600 animate-spin mx-auto mb-3" />
        <p className="text-gray-600">Chargement…</p>
      </Shell>
    );
  }

  if (error) {
    // Ne pas annoncer « lien invalide » sur une simple coupure réseau : seul un
    // vrai 404 (token inconnu ou tronqué par le client mail) le mérite. Même
    // distinction que la page de rapport public.
    const isNotFound = axios.isAxiosError(error) && error.response?.status === 404;
    return (
      <Shell>
        <AlertCircle className="h-10 w-10 text-red-400 mx-auto mb-4" />
        {isNotFound ? (
          <>
            <h1 className="text-xl font-bold text-gray-900 mb-2">Lien invalide</h1>
            <p className="text-gray-500 text-sm">
              Ce lien de désinscription est invalide ou a expiré. Il a pu être tronqué par votre
              logiciel de messagerie — essayez de le copier entièrement depuis l&apos;email.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-gray-900 mb-2">Page indisponible</h1>
            <p className="text-gray-500 text-sm mb-4">
              Vérifiez votre connexion internet et réessayez.
            </p>
            <Button variant="outline" size="sm" disabled={isRefetching} onClick={() => refetch()}>
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isRefetching ? 'animate-spin' : ''}`} />
              {isRefetching ? 'Chargement…' : 'Réessayer'}
            </Button>
          </>
        )}
      </Shell>
    );
  }

  if (!target) return null;

  // Déjà désinscrit — que ce soit d'un clic précédent ou de celui-ci. Le
  // message est le même dans les deux cas : ce qui compte pour la personne,
  // c'est que ce soit fait, pas de savoir quand.
  const done = mutation.isSuccess || target.alreadyUnsubscribed;

  if (done) {
    const email = mutation.data?.email ?? target.email;
    const senderName = mutation.data?.senderName ?? target.senderName;

    return (
      <Shell>
        <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto mb-4" />
        <h1 className="text-xl font-bold text-gray-900 mb-2">C&apos;est fait</h1>
        <p className="text-gray-600 text-sm mb-1">
          <span className="font-medium text-gray-900">{email}</span> ne recevra plus d&apos;emails
          de {senderName}.
        </p>
        <p className="text-gray-500 text-xs">
          Les relances qui étaient prévues ont été annulées. Vous pouvez fermer cette page.
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center mx-auto mb-5">
        <MailX className="h-7 w-7 text-white" />
      </div>

      <h1 className="text-xl font-bold text-gray-900 mb-2">Ne plus recevoir ces emails</h1>
      <p className="text-gray-600 text-sm mb-6">
        <span className="font-medium text-gray-900">{target.email}</span> ne recevra plus aucun
        email de {target.senderName}, ni message initial ni relance.
      </p>

      <div className="text-left mb-5">
        <label htmlFor="reason" className="block text-xs font-medium text-gray-600 mb-1.5">
          Une raison à nous partager ? <span className="text-gray-400">(facultatif)</span>
        </label>
        <textarea
          id="reason"
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Trop d'emails, sujet non pertinent…"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
        />
      </div>

      <Button
        className="w-full"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? (
          <>
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Désinscription…
          </>
        ) : (
          'Me désinscrire'
        )}
      </Button>

      {mutation.isError && (
        <p className="text-sm text-red-600 mt-3" role="alert">
          La désinscription n&apos;a pas pu être enregistrée. Réessayez dans un instant.
        </p>
      )}
    </Shell>
  );
}

/** Cadre commun à tous les états — même fond et même carte que le rapport public. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50/30 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl border shadow-sm px-6 py-8 text-center">
        {children}
      </div>

      <div className="flex items-center gap-2 mt-6">
        <div className="w-5 h-5 rounded-md bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
          <Zap className="h-3 w-3 text-white" />
        </div>
        <p className="text-xs text-muted-foreground">Envoyé avec SEOProspect</p>
      </div>

      {/* Quelqu'un qui arrive ici veut souvent savoir, au-delà de l'arrêt des
          envois, d'où venaient ses données. La réponse est dans la section 3
          de la politique de confidentialité. */}
      <Link
        href={LEGAL_ROUTES.privacy}
        className="text-xs text-muted-foreground hover:text-violet-700 underline underline-offset-2 mt-2"
      >
        Comment vos données sont traitées
      </Link>
    </div>
  );
}
