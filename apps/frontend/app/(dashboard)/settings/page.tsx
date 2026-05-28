'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuthStore } from '@/store';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { Separator } from '@/components/ui/separator';

const profileSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
});

type ProfileForm = z.infer<typeof profileSchema>;

export default function SettingsPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const { data } = await api.get('/auth/me');
      return data as { fullName: string; email: string; planType: string; auditQuotaDaily: number; emailQuotaDaily: number };
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    values: { fullName: me?.fullName ?? '', email: me?.email ?? '' },
  });

  const { mutate: updateProfile } = useMutation({
    mutationFn: async (data: ProfileForm) => {
      const response = await api.patch('/auth/me', data);
      return response.data;
    },
    onSuccess: () => toast({ title: 'Profile updated' }),
    onError: () => toast({ title: 'Error', description: 'Failed to update profile', variant: 'destructive' }),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Update your account information</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((d) => updateProfile(d))} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full name</Label>
              <Input id="fullName" {...register('fullName')} />
              {errors.fullName && <p className="text-sm text-destructive">{errors.fullName.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" {...register('email')} />
              {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
            </div>
            <Button type="submit" disabled={isSubmitting}>Save changes</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Plan & Quotas</CardTitle>
          <CardDescription>Your current subscription and usage limits</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm">Current plan</span>
            <Badge>{me?.planType ?? user?.planType ?? 'FREE'}</Badge>
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <span className="text-sm">Daily audit quota</span>
            <span className="font-medium">{me?.auditQuotaDaily ?? 10} audits/day</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">Daily email quota</span>
            <span className="font-medium">{me?.emailQuotaDaily ?? 30} emails/day</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
