import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AuditFlow — Prospection SEO par IA pour agences',
  description:
    "Transformez n'importe quel site web en client SEO qualifié. Audits automatisés, emails hyper-personnalisés, relances automatiques — en pilote automatique.",
  openGraph: {
    title: 'AuditFlow — Prospection SEO par IA',
    description:
      'Automatisez vos audits SEO et votre prospection personnalisée. Commencez gratuitement.',
    type: 'website',
    locale: 'fr_FR',
    siteName: 'AuditFlow',
  },
};

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white antialiased">
      {children}
    </div>
  );
}
