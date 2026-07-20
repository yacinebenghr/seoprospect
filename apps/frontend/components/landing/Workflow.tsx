'use client';

import { motion } from 'framer-motion';
import { Search, Zap, Send, MessageSquare } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

const steps = [
  {
    number: 1,
    icon: Search,
    title: 'Trouvez des leads',
    description: 'Saisissez une niche, une ville ou une URL. AuditFlow découvre des prospects avec de vrais problèmes SEO.',
    color: 'from-blue-500 to-blue-600',
    glow: 'shadow-blue-500/30',
    detail: 'Des dizaines de prospects en secondes',
  },
  {
    number: 2,
    icon: Zap,
    title: 'Générez l\'audit',
    description: 'Rapport SEO instantané par IA pour chaque domaine — problèmes techniques, quick wins et angle de vente.',
    color: 'from-violet-500 to-violet-600',
    glow: 'shadow-violet-500/30',
    detail: 'Audit complet en moins de 60 s',
  },
  {
    number: 3,
    icon: Send,
    title: 'Lancez la campagne',
    description: 'L\'IA Claude rédige des emails hyper-personnalisés à partir de l\'audit. Vous relisez et envoyez.',
    color: 'from-pink-500 to-rose-600',
    glow: 'shadow-pink-500/30',
    detail: 'Personnalisé pour chaque prospect',
  },
  {
    number: 4,
    icon: MessageSquare,
    title: 'Recevez des réponses',
    description: 'Les relances automatiques suivent le planning J+3, J+7, J+14. Vous vous réveillez avec des réponses chaudes.',
    color: 'from-emerald-500 to-teal-600',
    glow: 'shadow-emerald-500/30',
    detail: 'Relances 100 % automatiques',
  },
];

export default function Workflow() {
  return (
    <section id="workflow" className="py-24 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-blue-500/5 rounded-full blur-[80px]" />
      </div>

      <div className="max-w-7xl mx-auto relative">
        <AnimatedSection className="text-center mb-20">
          <p className="text-xs uppercase tracking-widest text-zinc-600 mb-3 font-medium">Comment ça marche</p>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight">
            Du prospect au client{' '}
            <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
              en 4 étapes
            </span>
          </h2>
          <p className="mt-4 text-zinc-400 max-w-2xl mx-auto">
            Un pipeline entièrement automatisé qui tourne en arrière-plan pendant que vous signez des contrats.
          </p>
        </AnimatedSection>

        {/* Desktop stepper */}
        <div className="hidden lg:block">
          {/* Connector line */}
          <div className="relative flex items-start justify-between mb-8">
            {/* Background line */}
            <div className="absolute top-6 left-[12.5%] right-[12.5%] h-px bg-white/8" />
            {/* Animated progress line */}
            <motion.div
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 1.2, delay: 0.3, ease: 'easeInOut' }}
              className="absolute top-6 left-[12.5%] right-[12.5%] h-px bg-gradient-to-r from-blue-500 via-violet-500 to-emerald-500 origin-left"
            />

            {steps.map((step, i) => (
              <AnimatedSection key={step.number} delay={i * 0.15} className="flex flex-col items-center w-1/4 px-4">
                <motion.div
                  whileHover={{ scale: 1.1 }}
                  className={`relative z-10 flex items-center justify-center w-12 h-12 rounded-full bg-gradient-to-br ${step.color} shadow-lg ${step.glow} mb-6`}
                >
                  <step.icon className="w-5 h-5 text-white" />
                  <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#0A0A0A] border border-white/10 flex items-center justify-center">
                    <span className="text-[10px] font-bold text-zinc-400">{step.number}</span>
                  </div>
                </motion.div>

                <h3 className="text-base font-semibold text-white mb-2 text-center">{step.title}</h3>
                <p className="text-zinc-500 text-sm text-center leading-relaxed mb-3">{step.description}</p>
                <span className="text-xs text-zinc-600 bg-white/5 border border-white/8 rounded-full px-3 py-1 text-center">
                  {step.detail}
                </span>
              </AnimatedSection>
            ))}
          </div>
        </div>

        {/* Mobile stepper */}
        <div className="lg:hidden space-y-0">
          {steps.map((step, i) => (
            <AnimatedSection key={step.number} delay={i * 0.1}>
              <div className="flex gap-4">
                {/* Left: number + line */}
                <div className="flex flex-col items-center">
                  <div className={`flex items-center justify-center w-10 h-10 rounded-full bg-gradient-to-br ${step.color} shadow-lg ${step.glow} shrink-0`}>
                    <step.icon className="w-4 h-4 text-white" />
                  </div>
                  {i < steps.length - 1 && (
                    <div className="w-px flex-1 bg-white/8 my-2 min-h-[40px]" />
                  )}
                </div>
                {/* Right: content */}
                <div className="pb-8">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs text-zinc-600 font-medium">Étape {step.number}</span>
                  </div>
                  <h3 className="text-base font-semibold text-white mb-1">{step.title}</h3>
                  <p className="text-zinc-500 text-sm leading-relaxed mb-2">{step.description}</p>
                  <span className="text-xs text-zinc-600 bg-white/5 border border-white/8 rounded-full px-3 py-1">
                    {step.detail}
                  </span>
                </div>
              </div>
            </AnimatedSection>
          ))}
        </div>
      </div>
    </section>
  );
}
