'use client';

import { Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuthStore } from '@/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PasswordInput } from '@/components/shared/PasswordInput';
import { useToast } from '@/components/ui/use-toast';
import { LEGAL_ROUTES } from '@/lib/legal';
import axios from 'axios';

const signupSchema = z.object({
  fullName: z.string().min(2, 'Le nom complet est requis'),
  email: z.string().email('Adresse email invalide'),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères'),
});

type SignupFormValues = z.infer<typeof signupSchema>;

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setToken, setUser } = useAuthStore();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    // Email pré-rempli depuis le CTA de la landing (/signup?email=…)
    defaultValues: { email: searchParams.get('email') ?? '' },
  });

  const onSubmit = async (data: SignupFormValues) => {
    try {
      const response = await api.post<{ accessToken: string; user: { id: string; email: string; fullName: string; planType: string; isAdmin?: boolean } }>(
        '/auth/signup',
        data,
      );
      // Purge défensive du cache React Query — voir login/page.tsx et
      // Sidebar.handleLogout (même fuite potentielle inter-comptes sur un
      // poste partagé, ici pour l'inscription juste après une déconnexion).
      queryClient.clear();
      setToken(response.data.accessToken);
      setUser(response.data.user);
      router.push('/dashboard');
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string })?.message ?? 'Inscription impossible. Réessayez.'
        : 'Inscription impossible. Réessayez.';
      toast({ title: "Erreur d'inscription", description: message, variant: 'destructive' });
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl font-bold">Créer un compte</CardTitle>
          <CardDescription>Automatisez votre prospection SEO dès aujourd'hui</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Nom complet</Label>
              <Input id="fullName" autoComplete="name" placeholder="Jeanne Dupont" {...register('fullName')} />
              {errors.fullName && <p className="text-sm text-destructive">{errors.fullName.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" placeholder="vous@entreprise.com" {...register('email')} />
              {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <PasswordInput id="password" autoComplete="new-password" placeholder="••••••••" {...register('password')} />
              {errors.password && <p className="text-sm text-destructive">{errors.password.message}</p>}
              <p className="text-xs text-muted-foreground">8 caractères minimum</p>
            </div>
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Création du compte…' : 'Créer mon compte'}
            </Button>
            {/* Acceptation « par action » plutôt qu'une case à cocher : le
                bouton porte l'engagement, la mention est juste au-dessus et
                les deux liens sont accessibles avant de cliquer. Une case
                obligatoire ajouterait une friction supplémentaire sans rien
                apporter de plus sur le plan probatoire pour un contrat B2B. */}
            <p className="text-xs text-muted-foreground text-center leading-relaxed">
              En créant un compte, vous acceptez les{' '}
              <Link href={LEGAL_ROUTES.terms} className="text-primary hover:underline">
                conditions générales
              </Link>{' '}
              et la{' '}
              <Link href={LEGAL_ROUTES.privacy} className="text-primary hover:underline">
                politique de confidentialité
              </Link>
              .
            </p>
          </form>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Déjà un compte ?{' '}
            <Link href="/login" className="text-primary hover:underline">
              Se connecter
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// useSearchParams exige une frontière Suspense au build (prerender statique)
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}
