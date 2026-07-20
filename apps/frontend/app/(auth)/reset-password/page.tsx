'use client';

import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import axios from 'axios';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PasswordInput } from '@/components/shared/PasswordInput';
import { useToast } from '@/components/ui/use-toast';
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, ShieldAlert } from 'lucide-react';

const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères'),
    confirmPassword: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Les mots de passe ne correspondent pas',
    path: ['confirmPassword'],
  });

type ResetPasswordForm = z.infer<typeof resetPasswordSchema>;

function extractErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as { message?: string } | undefined)?.message ?? 'Une erreur est survenue. Réessayez.';
  }
  return 'Une erreur est survenue. Réessayez.';
}

function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordForm>({ resolver: zodResolver(resetPasswordSchema) });

  const { mutate: resetPassword, isPending } = useMutation({
    mutationFn: async (data: ResetPasswordForm): Promise<void> => {
      await api.post('/auth/reset-password', { token, password: data.password });
    },
    onSuccess: () => {
      setDone(true);
      setTimeout(() => router.push('/login'), 3000);
    },
    onError: (err) => {
      toast({ title: 'Erreur', description: extractErrorMessage(err), variant: 'destructive' });
    },
  });

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="h-10 w-10 text-green-600 mx-auto" />
        <div>
          <p className="font-medium">Mot de passe mis à jour !</p>
          <p className="text-sm text-muted-foreground mt-1">Redirection vers la page de connexion...</p>
        </div>
        <Link href="/login" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
          Se connecter maintenant
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit((data) => resetPassword(data))} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="password">Nouveau mot de passe</Label>
        <PasswordInput id="password" autoComplete="new-password" placeholder="••••••••" autoFocus {...register('password')} />
        {errors.password && <p className="text-sm text-destructive">{errors.password.message}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Confirmer le mot de passe</Label>
        <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="••••••••" {...register('confirmPassword')} />
        {errors.confirmPassword && <p className="text-sm text-destructive">{errors.confirmPassword.message}</p>}
      </div>
      <Button type="submit" className="w-full" disabled={isSubmitting || isPending}>
        <KeyRound className="h-4 w-4 mr-2" />
        {isPending ? 'Mise à jour…' : 'Réinitialiser le mot de passe'}
      </Button>
    </form>
  );
}

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-2xl font-bold">Nouveau mot de passe</CardTitle>
        <CardDescription>
          {token
            ? 'Choisissez un nouveau mot de passe pour votre compte.'
            : 'Ce lien de réinitialisation est invalide.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-sm text-amber-800">
              Il manque le jeton de réinitialisation dans l&apos;adresse. Utilisez le lien complet reçu par
              email, ou demandez-en un nouveau.
            </p>
          </div>
        )}
        <Link
          href={token ? '/login' : '/forgot-password'}
          className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {token ? 'Retour à la connexion' : 'Demander un nouveau lien'}
        </Link>
      </CardContent>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <Suspense
        fallback={
          <Card className="w-full max-w-md">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">Chargement...</CardContent>
          </Card>
        }
      >
        <ResetPasswordContent />
      </Suspense>
    </div>
  );
}
