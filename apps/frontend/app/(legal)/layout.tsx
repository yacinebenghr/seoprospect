import type { Metadata } from 'next';

/**
 * Groupe des documents légaux (mentions légales, CGV, confidentialité).
 *
 * Contrairement au groupe `(public)` — rapports d'audit et désinscription, tous
 * en `noindex` parce qu'ils ne concernent qu'un destinataire précis — ces pages
 * ont vocation à être indexées : elles doivent être trouvables par un
 * prospect, par un client qui cherche les CGV, et par la CNIL.
 */
export const metadata: Metadata = {
  title: {
    template: '%s | AuditFlow',
    default: 'Informations légales | AuditFlow',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: 'website',
    siteName: 'AuditFlow',
    locale: 'fr_FR',
  },
};

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
