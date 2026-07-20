'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store';
import { Sidebar } from '@/components/shared/Sidebar';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { Menu, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useAuthStore((s) => s.token);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  // Drawer de navigation mobile (< lg). Sur desktop la sidebar est statique.
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (hasHydrated && !token) {
      router.replace('/login');
    }
  }, [hasHydrated, token, router]);

  // Ferme le drawer à chaque navigation (clic sur un lien de la sidebar)
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  // Ferme le drawer avec la touche Échap
  useEffect(() => {
    if (!navOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navOpen]);

  if (!hasHydrated || !token) return null;

  return (
    <div className="flex flex-col lg:flex-row h-screen bg-gray-50">
      {/* Barre supérieure mobile : hamburger + marque */}
      <header className="lg:hidden shrink-0 h-14 bg-white border-b flex items-center gap-3 px-4">
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          aria-label="Ouvrir le menu de navigation"
          className="p-2 -ml-2 rounded-md text-gray-600 hover:bg-accent"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shrink-0">
            <Zap className="h-3 w-3 text-white" />
          </div>
          <span className="text-sm font-bold text-gray-900">SEOProspect</span>
        </div>
      </header>

      {/* Backdrop du drawer mobile */}
      {navOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40"
          aria-hidden="true"
          onClick={() => setNavOpen(false)}
        />
      )}

      {/* Sidebar : drawer coulissant sur mobile, statique sur desktop */}
      <div
        className={cn(
          'fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-in-out',
          'lg:static lg:z-auto lg:translate-x-0 lg:transition-none',
          navOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <Sidebar onClose={() => setNavOpen(false)} />
      </div>

      <main className="flex-1 overflow-auto">
        <div className="p-4 sm:p-6">
          <ErrorBoundary>
            {children}
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
}
