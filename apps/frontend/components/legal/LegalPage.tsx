import Link from 'next/link';
import { AlertTriangle, Zap } from 'lucide-react';
import {
  BRAND,
  LEGAL_LAST_UPDATED,
  LEGAL_LAST_UPDATED_LABEL,
  LEGAL_ROUTES,
  isMissing,
  missingLegalFields,
} from '@/lib/legal';

/**
 * Cadre commun aux trois documents légaux.
 *
 * Fond et carte repris du rapport public et de la page de désinscription : ces
 * pages sont vues par des gens qui ne sont pas connectés, souvent arrivés
 * depuis un email, et doivent appartenir visiblement au même produit. Le thème
 * sombre de la page d'accueil, lui, ne convient pas à plusieurs milliers de
 * mots de texte dense.
 *
 * Composants serveur (aucun `'use client'`) : c'est du texte statique, il n'a
 * besoin d'aucun JavaScript côté client.
 */
export default function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  /** Une phrase sous le titre, qui dit à qui le document s'adresse. */
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50/30">
      <header className="border-b bg-white/70 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 group">
            <div className="w-6 h-6 rounded-md bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0">
              <Zap className="h-3.5 w-3.5 text-white" />
            </div>
            <span className="text-sm font-bold text-gray-900 group-hover:text-violet-700 transition-colors">
              {BRAND}
            </span>
          </Link>

          <nav aria-label="Documents légaux" className="flex items-center gap-4">
            <HeaderLink href={LEGAL_ROUTES.legalNotice}>Mentions légales</HeaderLink>
            <HeaderLink href={LEGAL_ROUTES.terms}>CGV</HeaderLink>
            <HeaderLink href={LEGAL_ROUTES.privacy}>Confidentialité</HeaderLink>
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">{title}</h1>
        <p className="mt-2 text-gray-600 text-sm leading-relaxed">{intro}</p>
        <p className="mt-3 text-xs text-gray-400">
          Dernière mise à jour :{' '}
          <time dateTime={LEGAL_LAST_UPDATED}>{LEGAL_LAST_UPDATED_LABEL}</time>
        </p>

        <IncompleteNotice />

        <div className="mt-8 space-y-8">{children}</div>
      </main>

      <footer className="border-t bg-white/50">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 text-xs text-gray-500 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {BRAND}. Tous droits réservés.
          </p>
          <Link href="/" className="hover:text-violet-700 transition-colors">
            Retour à l&apos;accueil
          </Link>
        </div>
      </footer>
    </div>
  );
}

function HeaderLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="text-xs text-gray-500 hover:text-violet-700 transition-colors whitespace-nowrap"
    >
      {children}
    </Link>
  );
}

/**
 * Bandeau affiché tant qu'un champ de `LEGAL_ENTITY` n'est pas renseigné.
 *
 * Il est volontairement visible en production, pas seulement en développement :
 * le risque qu'on cherche à écarter, c'est de mettre le produit en vente avec
 * des mentions légales encore à trous sans que personne ne s'en aperçoive. Un
 * bandeau gênant est la façon la plus sûre de ne pas l'oublier — et il dit au
 * lecteur ce qu'il en est, ce qu'un document faussement complet ne ferait pas.
 */
function IncompleteNotice() {
  const missing = missingLegalFields();
  if (missing.length === 0) return null;

  return (
    <div
      role="status"
      className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex gap-3"
    >
      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="text-xs text-amber-900 leading-relaxed">
        <p className="font-semibold">Document en cours de finalisation</p>
        <p className="mt-0.5 text-amber-800">
          Les informations suivantes ne sont pas encore renseignées :{' '}
          {missing.join(', ')}. Elles seront publiées avant l&apos;ouverture
          commerciale du service.
        </p>
      </div>
    </div>
  );
}

/** Une section numérotée du document. */
export function LegalSection({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="text-base font-semibold text-gray-900 mb-3">{heading}</h2>
      <div className="space-y-3 text-sm text-gray-600 leading-relaxed [&_a]:text-violet-700 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-violet-900">
        {children}
      </div>
    </section>
  );
}

/**
 * Affiche une valeur de `LEGAL_ENTITY`, ou un marqueur si elle manque.
 *
 * Le marqueur reste du texte lisible (et non un simple surlignage) pour que
 * quiconque relit la page — y compris un moteur de recherche ou un lecteur
 * d'écran — comprenne qu'il s'agit d'une valeur à venir et non d'une donnée.
 */
export function LegalValue({ value, label }: { value: string; label?: string }) {
  if (!isMissing(value)) return <>{value}</>;
  return (
    <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 border border-amber-200">
      {label ? `${label} à renseigner` : 'À renseigner'}
    </span>
  );
}

/** Ligne « intitulé : valeur » des mentions légales. */
export function LegalField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col sm:flex-row sm:gap-2">
      <dt className="text-sm text-gray-400 sm:w-52 shrink-0">{label}</dt>
      <dd className="text-sm text-gray-700">
        <LegalValue value={value} label={label} />
      </dd>
    </div>
  );
}
