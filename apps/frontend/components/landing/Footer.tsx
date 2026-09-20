'use client';

import Link from 'next/link';
import { Zap } from 'lucide-react';
import { LEGAL_ROUTES } from '@/lib/legal';

// Uniquement des liens qui mènent quelque part — les colonnes de liens morts
// (« Changelog », « Careers », « API Reference »… tous vers #) et les icônes
// sociales vers # minaient la crédibilité de la page. Ré-ajouter les réseaux
// sociaux ici quand les comptes existeront.
const links = {
  Produit: [
    { label: 'Fonctionnalités', href: '#features' },
    { label: 'Comment ça marche', href: '#workflow' },
    { label: 'Tarifs', href: '#pricing' },
    { label: 'Témoignages', href: '#testimonials' },
  ],
  Compte: [
    { label: 'Se connecter', href: '/login' },
    { label: 'Créer un compte', href: '/signup' },
    { label: 'Mot de passe oublié', href: '/forgot-password' },
  ],
  Contact: [
    { label: 'Support', href: 'mailto:support@seoprospect.io' },
    { label: 'Facturation', href: 'mailto:billing@seoprospect.io' },
  ],
  Légal: [
    { label: 'Mentions légales', href: LEGAL_ROUTES.legalNotice },
    { label: 'CGV', href: LEGAL_ROUTES.terms },
    { label: 'Confidentialité', href: LEGAL_ROUTES.privacy },
  ],
};

function FooterLink({ href, label }: { href: string; label: string }) {
  const className = 'text-sm text-zinc-600 hover:text-zinc-300 transition-colors duration-150';
  // Les ancres (#features) et mailto passent par <a>, les routes par <Link>
  if (href.startsWith('/')) {
    return (
      <Link href={href} className={className}>
        {label}
      </Link>
    );
  }
  return (
    <a href={href} className={className}>
      {label}
    </a>
  );
}

export default function Footer() {
  return (
    <footer className="relative pt-16 pb-10 px-4 sm:px-6 lg:px-8 border-t border-white/8">
      <div className="max-w-7xl mx-auto">
        {/* Top: logo + columns */}
        {/* 5 colonnes (marque + 4 catégories) : une seule rangée à partir de
            lg, deux rangées équilibrées sur tablette plutôt que cinq colonnes
            écrasées. */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-10 mb-14">
          {/* Brand column */}
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2 mb-4">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4 text-white" />
              </div>
              <span className="text-base font-bold bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-transparent">
                AuditFlow
              </span>
            </Link>
            <p className="text-zinc-600 text-sm leading-relaxed">
              La prospection SEO par IA pour les agences qui veulent grandir sans recruter.
            </p>
          </div>

          {/* Link columns */}
          {Object.entries(links).map(([category, items]) => (
            <div key={category}>
              <p className="text-xs font-semibold text-zinc-400 uppercase tracking-widest mb-4">
                {category}
              </p>
              <ul className="space-y-2.5">
                {items.map((item) => (
                  <li key={item.label}>
                    <FooterLink href={item.href} label={item.label} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Divider */}
        <div className="h-px bg-white/8 mb-8" />

        {/* Bottom bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-600">
          <p>© {new Date().getFullYear()} AuditFlow. Tous droits réservés.</p>
          <div className="flex items-center gap-1">
            <span>Propulsé par</span>
            <span className="ml-1 px-2 py-0.5 bg-white/5 border border-white/8 rounded-md text-zinc-500">
              Claude AI
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
