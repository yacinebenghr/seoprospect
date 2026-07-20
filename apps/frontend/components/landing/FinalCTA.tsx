'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

export default function FinalCTA() {
  const [email, setEmail] = useState('');
  const router = useRouter();

  // L'email saisi est transmis au formulaire d'inscription (pré-rempli) —
  // avant : le formulaire affichait « vous êtes sur la liste ! » sans rien
  // envoyer nulle part, et l'adresse était perdue.
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = email ? `?email=${encodeURIComponent(email)}` : '';
    router.push(`/signup${query}`);
  };

  return (
    <section className="py-32 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Gradient background */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-br from-blue-600/12 via-violet-600/10 to-pink-600/8" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[500px] bg-blue-500/10 rounded-full blur-[140px]" />
        <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
        {/* Floating orbs */}
        <motion.div
          animate={{ y: [0, -20, 0], opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute top-16 left-[15%] w-3 h-3 rounded-full bg-blue-400"
        />
        <motion.div
          animate={{ y: [0, 20, 0], opacity: [0.2, 0.5, 0.2] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
          className="absolute top-24 right-[20%] w-2 h-2 rounded-full bg-violet-400"
        />
        <motion.div
          animate={{ y: [0, -15, 0], opacity: [0.2, 0.4, 0.2] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 2 }}
          className="absolute bottom-24 left-[25%] w-2.5 h-2.5 rounded-full bg-pink-400"
        />
      </div>

      <div className="max-w-4xl mx-auto relative text-center">
        <AnimatedSection>
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-blue-500/10 border border-blue-500/20 rounded-full text-xs text-blue-400 font-medium mb-8">
            <Sparkles className="w-3.5 h-3.5" />
            Plan gratuit · Sans carte bancaire
          </div>

          <h2 className="text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight mb-6 leading-[1.05]">
            Vos 10 prochains clients sont{' '}
            <br className="hidden sm:block" />
            <span className="bg-gradient-to-r from-blue-400 via-violet-400 to-pink-400 bg-clip-text text-transparent">
              à une campagne près.
            </span>
          </h2>

          <p className="text-lg text-zinc-400 max-w-2xl mx-auto mb-12 leading-relaxed">
            Automatisez votre prospection, personnalisez chaque email et signez plus de clients —
            sans recruter.
          </p>
        </AnimatedSection>

        <AnimatedSection delay={0.15}>
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-xl mx-auto">
            <div className="flex-1 relative">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Votre email professionnel"
                aria-label="Votre email professionnel"
                className="w-full px-5 py-4 bg-white/6 border border-white/12 rounded-xl text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-blue-500/50 focus:bg-white/8 transition-all duration-200 backdrop-blur-sm"
              />
            </div>
            <motion.button
              type="submit"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="flex items-center justify-center gap-2 px-7 py-4 bg-gradient-to-r from-blue-500 to-violet-600 hover:from-blue-400 hover:to-violet-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-blue-500/30 transition-all duration-200 whitespace-nowrap cursor-pointer"
            >
              Créer mon compte
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </form>
        </AnimatedSection>

        <AnimatedSection delay={0.25}>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-6 text-xs text-zinc-600">
            {[
              '✓ Opérationnel en 5 minutes',
              '✓ Sans engagement',
              '✓ Vos données restent les vôtres',
            ].map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </AnimatedSection>
      </div>
    </section>
  );
}
