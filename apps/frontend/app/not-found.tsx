import Link from 'next/link';
import { Zap } from 'lucide-react';

/**
 * 404 applicative (App Router) — remplace la page 404 anglaise par défaut de
 * Next.js. Cas réel côté prospect : un lien de rapport public `/audit/<token>`
 * mal recopié tombe ici — la page doit rester de marque, en français, et
 * proposer une sortie quel que soit le contexte (connecté ou non).
 */
export default function NotFound() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white border rounded-xl shadow-sm p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center mx-auto">
          <Zap className="h-6 w-6 text-white" />
        </div>
        <div>
          <p className="text-5xl font-black text-gray-900">404</p>
          <p className="font-semibold text-gray-800 mt-2">Page introuvable</p>
          <p className="text-sm text-gray-500 mt-1">
            Cette page n'existe pas ou le lien que vous avez suivi est incomplet.
            Si vous avez reçu un lien de rapport d'audit, vérifiez qu'il a été copié en entier.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            Aller au tableau de bord
          </Link>
          <Link
            href="/"
            className="inline-flex items-center rounded-md border px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Page d'accueil
          </Link>
        </div>
      </div>
    </div>
  );
}
