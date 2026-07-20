'use client';

import { Clock, Mail, AlertCircle } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

const problems = [
  {
    icon: Clock,
    iconColor: 'text-red-400',
    iconBg: 'bg-red-400/10 border-red-400/20',
    title: 'Les audits manuels prennent des heures',
    description:
      'Vous auditez les sites à la main, un par un. Un rapport SEO technique complet prend 2 à 4 heures par site — et il reste encore l\'email de prospection à écrire.',
    stat: '4 h',
    statLabel: 'par audit manuel',
  },
  {
    icon: Mail,
    iconColor: 'text-orange-400',
    iconBg: 'bg-orange-400/10 border-orange-400/20',
    title: 'Les emails génériques finissent à la corbeille',
    description:
      'Les cold emails copiés-collés plafonnent à ~2 % de réponses. Un prospect supprime tout email qui ne parle pas de SES problèmes SEO concrets.',
    stat: '2%',
    statLabel: 'de taux de réponse moyen',
  },
  {
    icon: AlertCircle,
    iconColor: 'text-yellow-400',
    iconBg: 'bg-yellow-400/10 border-yellow-400/20',
    title: 'Les leads passent entre les mailles',
    description:
      'Sans système, les relances sont oubliées et les deals refroidissent. La majorité des leads chauds sont perdus faute de simple suivi.',
    stat: '60%',
    statLabel: 'de leads perdus par silence',
  },
];

export default function Problem() {
  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 relative">
      {/* Subtle separator */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-24 bg-gradient-to-b from-white/10 to-transparent" />

      <div className="max-w-7xl mx-auto">
        <AnimatedSection className="text-center mb-16">
          <p className="text-xs uppercase tracking-widest text-zinc-600 mb-3 font-medium">
            Le problème
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
            L&apos;ancienne méthode{' '}
            <span className="text-red-400">freine votre agence</span>
          </h2>
          <p className="mt-4 text-zinc-400 max-w-2xl mx-auto">
            La prospection SEO manuelle est lente, coûteuse et irrégulière. Voici ce qu&apos;elle vous coûte.
          </p>
        </AnimatedSection>

        <div className="grid md:grid-cols-3 gap-6">
          {problems.map((problem, i) => (
            <AnimatedSection key={problem.title} delay={i * 0.1}>
              <div className="group relative h-full bg-white/3 border border-white/8 rounded-2xl p-6 hover:border-white/15 transition-all duration-300 overflow-hidden">
                {/* Background glow on hover */}
                <div className="absolute inset-0 bg-gradient-to-br from-red-500/0 to-orange-500/0 group-hover:from-red-500/5 group-hover:to-orange-500/5 transition-all duration-500 rounded-2xl" />

                <div className="relative">
                  <div className={`inline-flex items-center justify-center w-10 h-10 rounded-xl border ${problem.iconBg} mb-5`}>
                    <problem.icon className={`w-5 h-5 ${problem.iconColor}`} />
                  </div>

                  <h3 className="text-lg font-semibold text-white mb-3">{problem.title}</h3>
                  <p className="text-zinc-500 text-sm leading-relaxed">{problem.description}</p>

                  <div className="mt-6 pt-6 border-t border-white/8 flex items-end gap-2">
                    <span className={`text-3xl font-bold ${problem.iconColor}`}>{problem.stat}</span>
                    <span className="text-xs text-zinc-600 mb-1.5">{problem.statLabel}</span>
                  </div>
                </div>
              </div>
            </AnimatedSection>
          ))}
        </div>
      </div>
    </section>
  );
}
