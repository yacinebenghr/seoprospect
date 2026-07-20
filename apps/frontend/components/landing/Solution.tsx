'use client';

import { CheckCircle2 } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

const solutions = [
  {
    number: '01',
    title: 'Audits IA en 30 secondes',
    description:
      'Saisissez n\'importe quel domaine et obtenez une analyse SEO technique complète — performance, problèmes critiques, quick wins — instantanément. Zéro travail manuel.',
    highlight: '4 h gagnées par prospect',
  },
  {
    number: '02',
    title: 'Prospection hyper-personnalisée',
    description:
      'L\'IA Claude lit les résultats de l\'audit et rédige un email sur mesure qui parle directement des faiblesses SEO de chaque prospect. Fini les messages génériques.',
    highlight: 'Chaque email est unique',
  },
  {
    number: '03',
    title: 'Relances automatisées',
    description:
      'Une séquence multi-étapes tourne toute seule — relance 1, relance 2, email de clôture. Chaque lead est suivi jusqu\'à sa réponse, sans rien oublier.',
    highlight: 'Aucun lead oublié',
  },
];

export default function Solution() {
  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 relative">
      {/* Gradient divider */}
      <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

      <div className="max-w-7xl mx-auto">
        <AnimatedSection className="text-center mb-16">
          <p className="text-xs uppercase tracking-widest text-zinc-600 mb-3 font-medium">
            La solution
          </p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
            AuditFlow s&apos;occupe de tout.{' '}
            <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
              Automatiquement.
            </span>
          </h2>
          <p className="mt-4 text-zinc-400 max-w-2xl mx-auto">
            Une seule plateforme remplace tout votre workflow de prospection manuel. Configurez une
            fois, et concentrez-vous sur la signature des contrats.
          </p>
        </AnimatedSection>

        <div className="grid lg:grid-cols-3 gap-6">
          {solutions.map((sol, i) => (
            <AnimatedSection key={sol.title} delay={i * 0.12}>
              <div className="group relative h-full rounded-2xl overflow-hidden">
                {/* Gradient border */}
                <div className="absolute inset-0 bg-gradient-to-br from-blue-500/20 to-violet-600/20 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div className="absolute inset-[1px] bg-[#0D0D0D] rounded-2xl" />

                <div className="relative bg-white/3 border border-white/8 rounded-2xl p-7 h-full flex flex-col group-hover:border-blue-500/30 transition-all duration-300">
                  <span className="text-5xl font-black text-white/5 leading-none mb-4">{sol.number}</span>

                  <div className="flex items-start gap-3 mb-4">
                    <div className="mt-0.5 w-5 h-5 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-3 h-3 text-white" />
                    </div>
                    <h3 className="text-lg font-semibold text-white leading-tight">{sol.title}</h3>
                  </div>

                  <p className="text-zinc-500 text-sm leading-relaxed flex-1">{sol.description}</p>

                  <div className="mt-6 inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-xs font-medium w-fit">
                    <CheckCircle2 className="w-3 h-3" />
                    {sol.highlight}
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
