import type { Metadata } from 'next';

// Les pages auth sont des client components : le titre d'onglet se déclare
// ici, dans un layout serveur par segment (template racine « %s | SEOProspect »).
export const metadata: Metadata = {
  title: 'Connexion',
  description: 'Connectez-vous à votre espace SEOProspect.',
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
