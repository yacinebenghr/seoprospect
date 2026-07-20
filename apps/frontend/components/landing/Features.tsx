'use client';

import { motion } from 'framer-motion';
import { Search, Target, Mail, RefreshCw, BarChart2, TrendingUp } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

const features = [
  {
    icon: Search,
    title: 'Audits SEO par IA',
    description:
      'Analyse technique instantanée de n\'importe quel domaine — performance, problèmes critiques, quick wins et un angle de vente personnalisé.',
    gradient: 'from-blue-500/20 to-cyan-500/20',
    border: 'hover:border-blue-500/30',
    iconColor: 'text-blue-400',
    iconBg: 'bg-blue-500/10',
  },
  {
    icon: Target,
    title: 'Découverte de prospects',
    description:
      'Trouvez des prospects par niche, ville ou mot-clé via Google Places. AuditFlow révèle les sites avec de vrais problèmes SEO — vos clients idéaux.',
    gradient: 'from-violet-500/20 to-purple-500/20',
    border: 'hover:border-violet-500/30',
    iconColor: 'text-violet-400',
    iconBg: 'bg-violet-500/10',
  },
  {
    icon: Mail,
    title: 'Emails personnalisés',
    description:
      'L\'IA Claude rédige les emails à partir des résultats d\'audit. Chaque message cite des problèmes réels du site du prospect.',
    gradient: 'from-pink-500/20 to-rose-500/20',
    border: 'hover:border-pink-500/30',
    iconColor: 'text-pink-400',
    iconBg: 'bg-pink-500/10',
  },
  {
    icon: RefreshCw,
    title: 'Relances automatiques',
    description:
      'Séquences multi-étapes avec délais intelligents — relance 1, 2 et email final. Elles tournent pendant que vous dormez.',
    gradient: 'from-emerald-500/20 to-teal-500/20',
    border: 'hover:border-emerald-500/30',
    iconColor: 'text-emerald-400',
    iconBg: 'bg-emerald-500/10',
  },
  {
    icon: BarChart2,
    title: 'Pipeline Kanban',
    description:
      'Suivez chaque lead, réponse et conversion dans un pipeline visuel. Sachez exactement où en est chaque deal.',
    gradient: 'from-amber-500/20 to-orange-500/20',
    border: 'hover:border-amber-500/30',
    iconColor: 'text-amber-400',
    iconBg: 'bg-amber-500/10',
  },
  {
    icon: TrendingUp,
    title: 'Analytics',
    description:
      'Taux d\'ouverture, réponses, conversions par niche — tout au même endroit. Renforcez ce qui marche, coupez ce qui ne marche pas.',
    gradient: 'from-sky-500/20 to-blue-500/20',
    border: 'hover:border-sky-500/30',
    iconColor: 'text-sky-400',
    iconBg: 'bg-sky-500/10',
  },
];

export default function Features() {
  return (
    <section id="features" className="py-24 px-4 sm:px-6 lg:px-8 relative">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-violet-600/8 rounded-full blur-[120px]" />
      </div>

      <div className="max-w-7xl mx-auto relative">
        <AnimatedSection className="text-center mb-16">
          <p className="text-xs uppercase tracking-widest text-zinc-600 mb-3 font-medium">Fonctionnalités</p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
            Tout ce qu&apos;il faut pour{' '}
            <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
              industrialiser votre prospection SEO
            </span>
          </h2>
          <p className="mt-4 text-zinc-400 max-w-2xl mx-auto">
            Six outils qui travaillent ensemble pour transformer des prospects froids en clients payants — en pilote automatique.
          </p>
        </AnimatedSection>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((feature, i) => (
            <AnimatedSection key={feature.title} delay={i * 0.07}>
              <motion.div
                whileHover={{ scale: 1.02, y: -2 }}
                transition={{ duration: 0.2 }}
                className={`group relative h-full bg-white/3 backdrop-blur-sm border border-white/8 rounded-2xl p-6 cursor-pointer overflow-hidden transition-all duration-300 ${feature.border}`}
              >
                {/* Hover gradient */}
                <div className={`absolute inset-0 bg-gradient-to-br ${feature.gradient} opacity-0 group-hover:opacity-100 transition-opacity duration-500 rounded-2xl`} />

                {/* Border glow */}
                <div className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  style={{ boxShadow: 'inset 0 0 0 1px rgba(59, 130, 246, 0.15)' }}
                />

                <div className="relative">
                  <div className={`inline-flex items-center justify-center w-10 h-10 rounded-xl ${feature.iconBg} mb-5`}>
                    <feature.icon className={`w-5 h-5 ${feature.iconColor}`} />
                  </div>
                  <h3 className="text-base font-semibold text-white mb-2">{feature.title}</h3>
                  <p className="text-zinc-500 text-sm leading-relaxed">{feature.description}</p>
                </div>
              </motion.div>
            </AnimatedSection>
          ))}
        </div>
      </div>
    </section>
  );
}
