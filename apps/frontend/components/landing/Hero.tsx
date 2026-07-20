'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, TrendingUp, Globe, Zap } from 'lucide-react';

// Entreprises fictives — un mockup crédible du produit (PME locales, le vrai
// cas d'usage) plutôt que des marques réelles présentées comme des leads.
const mockLeads = [
  { company: 'Plomberie Martin', domain: 'plomberie-martin.fr', score: 34, status: 'Répondu', color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
  { company: 'Cabinet Lefèvre', domain: 'cabinet-lefevre.fr', score: 51, status: 'Audit prêt', color: 'text-blue-400', bg: 'bg-blue-400/10' },
  { company: 'Garage du Centre', domain: 'garageducentre.fr', score: 42, status: 'Envoyé', color: 'text-violet-400', bg: 'bg-violet-400/10' },
  { company: 'Fleuriste Rosalie', domain: 'fleuriste-rosalie.fr', score: 28, status: 'Répondu', color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
];

function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? 'bg-emerald-400' : score >= 60 ? 'bg-blue-400' : 'bg-orange-400';
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 bg-white/10 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className="text-xs text-zinc-400">{score}</span>
    </div>
  );
}

export default function Hero() {
  return (
    <section className="relative min-h-screen flex items-center pt-16 overflow-hidden">
      {/* Animated background glow */}
      <div className="absolute inset-0 pointer-events-none">
        <motion.div
          animate={{
            opacity: [0.3, 0.5, 0.3],
            scale: [1, 1.05, 1],
          }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-blue-500/20 rounded-full blur-[120px]"
        />
        <motion.div
          animate={{
            opacity: [0.2, 0.35, 0.2],
            scale: [1, 1.08, 1],
          }}
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
          className="absolute top-1/3 left-1/2 -translate-x-1/4 w-[400px] h-[400px] bg-violet-600/20 rounded-full blur-[100px]"
        />
      </div>

      {/* Grid lines */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-32">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          {/* Left: copy */}
          <div>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-medium mb-6"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
              </span>
              Nouveau · Propulsé par l&apos;IA Claude
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="text-4xl sm:text-5xl lg:text-6xl font-bold text-white leading-[1.08] tracking-tight"
            >
              Transformez n&apos;importe quel site web en{' '}
              <span className="bg-gradient-to-r from-blue-400 to-violet-400 bg-clip-text text-transparent">
                client SEO qualifié
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="mt-6 text-lg text-zinc-400 leading-relaxed max-w-lg"
            >
              AuditFlow trouve des prospects, réalise des audits SEO par IA et envoie des emails de
              prospection personnalisés — automatiquement.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              className="mt-8 flex flex-col sm:flex-row gap-3"
            >
              <Link
                href="/signup"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-500 to-violet-600 text-white font-semibold text-sm hover:from-blue-400 hover:to-violet-500 transition-all duration-200 shadow-lg shadow-blue-500/25 group"
              >
                Commencer gratuitement
                <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-white/10 text-zinc-300 font-medium text-sm hover:border-white/20 hover:text-white transition-all duration-200"
              >
                Se connecter
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.45 }}
              className="mt-6 flex flex-wrap gap-x-5 gap-y-2"
            >
              {['Sans carte bancaire', 'Prêt en 2 minutes', 'Sans engagement'].map((item) => (
                <div key={item} className="flex items-center gap-1.5 text-xs text-zinc-500">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  {item}
                </div>
              ))}
            </motion.div>
          </div>

          {/* Right: Dashboard mockup */}
          <motion.div
            initial={{ opacity: 0, y: 32, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.2, ease: [0.21, 0.47, 0.32, 0.98] }}
            className="relative"
          >
            {/* Outer glow */}
            <div className="absolute -inset-4 bg-gradient-to-r from-blue-500/20 to-violet-600/20 rounded-2xl blur-xl" />

            {/* Card */}
            <div className="relative bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
              {/* Top bar */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-white/3">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5">
                    <div className="w-3 h-3 rounded-full bg-red-500/60" />
                    <div className="w-3 h-3 rounded-full bg-yellow-500/60" />
                    <div className="w-3 h-3 rounded-full bg-emerald-500/60" />
                  </div>
                  <span className="text-xs text-zinc-500 ml-2">AuditFlow — Pipeline de leads</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-zinc-600">
                  <TrendingUp className="w-3 h-3 text-emerald-500" />
                  <span className="text-emerald-500">+24% cette semaine</span>
                </div>
              </div>

              {/* Stats row */}
              <div className="grid grid-cols-3 gap-px bg-white/5 border-b border-white/10">
                {[
                  { label: 'Leads', value: '142', icon: Globe },
                  { label: 'Audits', value: '89', icon: Zap },
                  { label: 'Réponses', value: '23', icon: TrendingUp },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="bg-[#0A0A0A] px-4 py-3">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Icon className="w-3 h-3 text-zinc-600" />
                      <span className="text-xs text-zinc-600">{label}</span>
                    </div>
                    <p className="text-lg font-bold text-white">{value}</p>
                  </div>
                ))}
              </div>

              {/* Table header */}
              <div className="grid grid-cols-4 gap-4 px-4 py-2 text-xs text-zinc-600 border-b border-white/5">
                <span>Entreprise</span>
                <span>Domaine</span>
                <span>Score SEO</span>
                <span>Statut</span>
              </div>

              {/* Table rows */}
              <div className="divide-y divide-white/5">
                {mockLeads.map((lead, i) => (
                  <motion.div
                    key={lead.company}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.4 + i * 0.1 }}
                    className="grid grid-cols-4 gap-4 px-4 py-3 items-center hover:bg-white/3 transition-colors"
                  >
                    <span className="text-sm font-medium text-white truncate">{lead.company}</span>
                    <span className="text-xs text-zinc-500 truncate">{lead.domain}</span>
                    <ScoreBar score={lead.score} />
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${lead.bg} ${lead.color} w-fit`}>
                      {lead.status}
                    </span>
                  </motion.div>
                ))}
              </div>

              {/* Footer */}
              <div className="px-4 py-3 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-zinc-600">4 leads sur 142</span>
                <span className="text-xs text-blue-400">Tout voir →</span>
              </div>
            </div>

            {/* Floating badge */}
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.8, duration: 0.4 }}
              className="absolute -bottom-4 -left-4 bg-gradient-to-r from-blue-500 to-violet-600 text-white text-xs font-semibold px-3 py-2 rounded-xl shadow-lg shadow-blue-500/30"
            >
              ⚡ Audit généré en 28 s
            </motion.div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
