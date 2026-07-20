'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Mail, MailCheck } from 'lucide-react';

const forgotPasswordSchema = z.object({
  email: z.string().email('Adresse email invalide'),
});

type ForgotPasswordForm = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordForm>({ resolver: zodResolver(forgotPasswordSchema) });

  const { mutate: requestReset, isPending } = useMutation({
    mutationFn: async (data: ForgotPasswordForm) => {
      await api.post('/auth/forgot-password', data);
      return data.email;
    },
    // Whether or not the address is registered, the backend always responds 200
    // (to avoid leaking which emails have accounts) — so the UI must do the same:
    // show one neutral confirmation regardless of outcome, and never surface a
    // "this email doesn't exist" style error.
    onSuccess: (email) => setSentTo(email),
    onError: (_err, variables) => setSentTo(variables.email),
  });

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-2xl font-bold">Mot de passe oublié</CardTitle>
          <CardDescription>
            {sentTo
              ? 'Vérifiez votre boîte de réception'
              : 'Indiquez votre adresse email et nous vous enverrons un lien pour le réinitialiser.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sentTo ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
                <MailCheck className="h-5 w-5 text-green-600 shrink-0 mt-0.5" />
                <p className="text-sm text-green-800">
                  Si un compte existe pour <strong>{sentTo}</strong>, un email contenant un lien de
                  réinitialisation vient de partir. Pensez à vérifier vos spams — le lien est valable{' '}
                  <strong>1 heure</strong>.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Retour à la connexion
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit((data) => requestReset(data))} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="vous@entreprise.com"
                  autoFocus
                  {...register('email')}
                />
                {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting || isPending}>
                <Mail className="h-4 w-4 mr-2" />
                {isPending ? 'Envoi en cours…' : 'Envoyer le lien de réinitialisation'}
              </Button>
              <Link
                href="/login"
                className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Retour à la connexion
              </Link>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
