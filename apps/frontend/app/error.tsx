'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

/**
 * Error boundary racine (App Router) — attrape les erreurs de rendu non gérées
 * de tous les segments (auth, public, landing… — le dashboard a en plus son
 * propre <ErrorBoundary>). Sans ce fichier, Next.js affiche son écran d'erreur
 * générique en anglais.
 */
export default function GlobalSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Trace côté client pour le debug (pas de service de télémétrie branché).
    console.error('[app/error]', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white border border-red-100 rounded-xl shadow-sm p-8 text-center space-y-5">
        <AlertTriangle className="h-10 w-10 text-red-400 mx-auto" />
        <div>
          <p className="font-semibold text-gray-900">Une erreur inattendue est survenue</p>
          <p className="text-sm text-gray-500 mt-1">
            L'application a rencontré un problème. Réessayez — si l'erreur persiste,
            rechargez la page ou revenez au tableau de bord.
          </p>
          {error?.digest && (
            <p className="text-[10px] text-gray-400 mt-2">Réf. erreur : {error.digest}</p>
          )}
        </div>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Réessayer
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center rounded-md border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Tableau de bord
          </Link>
        </div>
      </div>
    </div>
  );
}
