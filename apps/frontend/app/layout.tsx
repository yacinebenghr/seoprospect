import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: {
    template: '%s | SEOProspect',
    default: 'SEOProspect — Prospection SEO automatisée par IA',
  },
  description:
    "Transformez n'importe quel site web en lead SEO qualifié. Auditez, personnalisez vos emails et obtenez plus de clients en automatique.",
  openGraph: {
    type: 'website',
    siteName: 'SEOProspect',
    locale: 'fr_FR',
    title: 'SEOProspect — Prospection SEO automatisée par IA',
    description:
      "Transformez n'importe quel site web en lead SEO qualifié. Auditez, personnalisez vos emails et obtenez plus de clients en automatique.",
  },
  twitter: {
    card: 'summary',
    title: 'SEOProspect — Prospection SEO automatisée par IA',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
