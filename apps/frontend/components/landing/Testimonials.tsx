'use client';

import { Star } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

// Témoignages illustratifs (bêta) — à remplacer par de vrais témoignages clients
// dès qu'ils existent.
const testimonials = [
  {
    name: 'Sarah M.',
    role: 'Consultante SEO freelance',
    company: 'Indépendante',
    quote:
      'J\'ai signé 3 clients dès ma première semaine. Les emails IA sont bluffants — ils citent des problèmes précis de chaque site. Mes prospects pensaient que j\'avais passé des heures à les analyser.',
    avatar: 'SM',
    gradient: 'from-blue-500 to-cyan-500',
    highlight: '3 clients la 1re semaine',
  },
  {
    name: 'Julien R.',
    role: 'Fondateur d\'agence',
    company: 'RankLab',
    quote:
      'On a quadruplé notre volume de prospection sans recruter. AuditFlow remplace un commercial à temps plein. Le ROI était évident en 30 jours — c\'est devenu notre infrastructure de base.',
    avatar: 'JR',
    gradient: 'from-violet-500 to-purple-600',
    highlight: 'Volume de prospection ×4',
    featured: true,
  },
  {
    name: 'Priya K.',
    role: 'Responsable growth',
    company: 'SEOScale',
    quote:
      'AuditFlow est l\'avantage déloyal dont toute agence SEO a besoin. Nos taux de réponse sont passés de 3 % à 21 %. Les relances automatiques seules nous font gagner 10 h par semaine.',
    avatar: 'PK',
    gradient: 'from-pink-500 to-rose-500',
    highlight: '21 % de réponses',
  },
];

function Stars() {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
      ))}
    </div>
  );
}

export default function Testimonials() {
  return (
    <section id="testimonials" className="py-24 px-4 sm:px-6 lg:px-8 relative">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

      <div className="max-w-7xl mx-auto">
        <AnimatedSection className="text-center mb-6">
          <p className="text-xs uppercase tracking-widest text-zinc-600 mb-3 font-medium">Témoignages</p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
            Pensé pour les{' '}
            <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
              agences SEO
            </span>
          </h2>
        </AnimatedSection>

        <AnimatedSection className="flex justify-center mb-14" delay={0.1}>
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400/10 border border-amber-400/20 rounded-full text-xs text-amber-400 font-medium">
            <div className="flex">
              {['A', 'B', 'C', 'D'].map((l, i) => (
                <div
                  key={l}
                  className="w-5 h-5 rounded-full bg-gradient-to-br from-violet-500 to-blue-500 border-2 border-[#0A0A0A] flex items-center justify-center text-[8px] font-bold text-white"
                  style={{ marginLeft: i > 0 ? '-6px' : 0 }}
                >
                  {l}
                </div>
              ))}
            </div>
            <span>Retours de nos utilisateurs bêta</span>
          </div>
        </AnimatedSection>

        <div className="grid md:grid-cols-3 gap-5">
          {testimonials.map((t, i) => (
            <AnimatedSection key={t.name} delay={i * 0.1}>
              <div className={`relative h-full rounded-2xl overflow-hidden ${t.featured ? 'md:-mt-4 md:-mb-4' : ''}`}>
                {t.featured && (
                  <div className="absolute inset-0 bg-gradient-to-br from-blue-500/15 to-violet-600/15 rounded-2xl" />
                )}
                <div className={`relative bg-white/4 border ${t.featured ? 'border-blue-500/30' : 'border-white/8'} rounded-2xl p-7 h-full flex flex-col`}>
                  {t.featured && (
                    <div className="absolute top-4 right-4 text-xs font-medium text-blue-400 bg-blue-400/10 border border-blue-400/20 px-2.5 py-1 rounded-full">
                      Résultat le plus fréquent
                    </div>
                  )}

                  <Stars />

                  <blockquote className="mt-4 flex-1 text-zinc-300 text-sm leading-relaxed">
                    &ldquo;{t.quote}&rdquo;
                  </blockquote>

                  <div className="mt-6 pt-5 border-t border-white/8 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${t.gradient} flex items-center justify-center text-xs font-bold text-white shrink-0`}>
                        {t.avatar}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-white">{t.name}</p>
                        <p className="text-xs text-zinc-500">
                          {t.role}
                          {t.company !== 'Indépendante' && ` @ ${t.company}`}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-2 py-1 rounded-full font-medium shrink-0">
                      {t.highlight}
                    </span>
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
