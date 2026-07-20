import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Créer un compte',
  description:
    'Créez votre compte SEOProspect gratuitement — sans carte bancaire — et automatisez votre prospection SEO.',
};

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
