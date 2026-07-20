'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { CheckCircle2, Zap } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

// Source de vérité : les 4 plans réels de l'application (voir Settings + billing).
// Toute évolution des plans doit être répercutée ici ET dans settings/page.tsx.
const plans = [
  {
    name: 'Free',
    price: 0,
    description: 'Pour tester le workflow complet, sans carte bancaire.',
    border: 'border-white/8',
    hoverBorder: 'hover:border-emerald-500/30',
    buttonStyle: 'bg-white/8 hover:bg-white/12 text-white border border-white/15',
    features: [
      '10 audits IA / jour',
      '30 emails / jour',
      'Découverte de prospects',
      'Messages IA personnalisés',
      'Pipeline Kanban',
    ],
  },
  {
    name: 'Starter',
    price: 49,
    description: 'Pour les freelances et consultants SEO indépendants.',
    border: 'border-white/8',
    hoverBorder: 'hover:border-blue-500/30',
    buttonStyle: 'bg-white/8 hover:bg-white/12 text-white border border-white/15',
    features: [
      '50 audits IA / jour',
      '100 emails / jour',
      'Relances automatiques',
      'Export PDF des audits',
      'SMTP personnalisé',
      'Support prioritaire',
    ],
  },
  {
    name: 'Pro',
    price: 99,
    description: 'Pour les agences en croissance qui ont besoin de volume.',
    border: 'border-blue-500/40',
    hoverBorder: '',
    buttonStyle:
      'bg-gradient-to-r from-blue-500 to-violet-600 hover:from-blue-400 hover:to-violet-500 text-white shadow-lg shadow-blue-500/25',
    featured: true,
    badge: 'Le plus populaire',
    features: [
      '200 audits IA / jour',
      '500 emails / jour',
      '3 utilisateurs',
      'Templates personnalisés',
      'A/B testing des messages',
      'Analytics avancées',
    ],
  },
  {
    name: 'Agency',
    price: 249,
    description: 'Pour les agences qui industrialisent leur prospection.',
    border: 'border-white/8',
    hoverBorder: 'hover:border-violet-500/30',
    buttonStyle: 'bg-white/8 hover:bg-white/12 text-white border border-white/15',
    features: [
      'Audits illimités',
      'Emails illimités',
      '10 utilisateurs',
      'Rapports white-label',
      'API publique',
      'Onboarding dédié',
    ],
  },
];

export default function Pricing() {
  return (
    <section id="pricing" className="py-24 px-4 sm:px-6 lg:px-8 relative">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] bg-violet-600/6 rounded-full blur-[120px]" />
      </div>
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

      <div className="max-w-7xl mx-auto relative">
        <AnimatedSection className="text-center mb-14">
          <p className="text-xs uppercase tracking-widest text-zinc-600 mb-3 font-medium">Tarifs</p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
            Des tarifs simples et{' '}
            <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
              transparents
            </span>
          </h2>
          <p className="mt-4 text-zinc-400 max-w-2xl mx-auto">
            Commencez gratuitement, évoluez quand vous en avez besoin. Sans engagement, résiliable à
            tout moment.
          </p>
        </AnimatedSection>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 items-start">
          {plans.map((plan, i) => (
            <AnimatedSection key={plan.name} delay={i * 0.08}>
              <div className={`relative rounded-2xl overflow-hidden ${plan.featured ? 'lg:-mt-4 lg:-mb-4' : ''}`}>
                {plan.featured && (
                  <div className="absolute inset-0 bg-gradient-to-br from-blue-500/15 to-violet-600/15 rounded-2xl" />
                )}
                <div
                  className={`relative bg-white/4 border ${plan.border} ${plan.hoverBorder} rounded-2xl p-7 h-full flex flex-col transition-all duration-300`}
                >
                  {plan.badge && (
                    <div className="absolute top-5 right-5 flex items-center gap-1.5 text-xs font-semibold text-blue-400 bg-blue-400/10 border border-blue-400/20 px-2.5 py-1 rounded-full">
                      <Zap className="w-3 h-3" />
                      {plan.badge}
                    </div>
                  )}

                  <div className="mb-6">
                    <h3 className="text-lg font-bold text-white mb-1">{plan.name}</h3>
                    <p className="text-zinc-500 text-sm leading-relaxed">{plan.description}</p>
                  </div>

                  <div className="mb-7">
                    <div className="flex items-end gap-1">
                      <span className="text-5xl font-black text-white">{plan.price}€</span>
                      <span className="text-zinc-500 text-sm mb-2">/mois</span>
                    </div>
                    {plan.price === 0 && (
                      <p className="text-xs text-emerald-400 mt-1">Sans carte bancaire</p>
                    )}
                  </div>

                  <ul className="space-y-2.5 mb-8 flex-1">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-sm text-zinc-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        {feature}
                      </li>
                    ))}
                  </ul>

                  <Link href="/signup" className="block">
                    <motion.span
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className={`flex items-center justify-center w-full py-3 px-6 rounded-xl text-sm font-semibold transition-all duration-200 cursor-pointer ${plan.buttonStyle}`}
                    >
                      {plan.price === 0 ? 'Commencer gratuitement' : `Choisir ${plan.name}`}
                    </motion.span>
                  </Link>
                </div>
              </div>
            </AnimatedSection>
          ))}
        </div>

        {/* Footer note */}
        <AnimatedSection className="text-center mt-10" delay={0.3}>
          <p className="text-zinc-600 text-sm">
            Commencez avec le plan Free, passez à un plan supérieur directement depuis
            l&apos;application.{' '}
            <span className="text-zinc-400">Sans engagement, résiliable à tout moment.</span>
          </p>
        </AnimatedSection>
      </div>
    </section>
  );
}
