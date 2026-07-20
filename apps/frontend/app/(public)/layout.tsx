import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: {
    template: '%s | SEOProspect',
    default: 'Rapport SEO | SEOProspect',
  },
  description: "Rapport d'audit SEO généré par SEOProspect — analyse complète de la performance et des problèmes SEO de votre site web.",
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    type: 'website',
    siteName: 'SEOProspect',
    locale: 'fr_FR',
  },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
