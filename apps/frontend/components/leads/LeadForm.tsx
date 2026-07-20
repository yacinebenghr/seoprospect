'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lead, LeadSource } from '@seoprospect/shared';
import { useCreateLead, useUpdateLead } from '@/hooks/useLeads';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';

const leadSchema = z.object({
  companyName: z.string().min(1, "Le nom de l'entreprise est requis"),
  website: z.string().url('URL invalide — incluez https:// (ex. https://exemple.fr)'),
  niche: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  contactName: z.string().optional(),
  contactEmail: z.string().email('Adresse email invalide').optional().or(z.literal('')),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

type LeadFormData = z.infer<typeof leadSchema>;

interface LeadFormProps {
  lead?: Lead;
  onSuccess: () => void;
}

/** Extract the French server message (class-validator returns string | string[]). */
function serverMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data?.message;
  if (Array.isArray(msg)) return msg[0] ?? fallback;
  return msg ?? fallback;
}

export function LeadForm({ lead, onSuccess }: LeadFormProps) {
  const { toast } = useToast();
  const { mutate: createLead, isPending: creating } = useCreateLead();
  const { mutate: updateLead, isPending: updating } = useUpdateLead();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LeadFormData>({
    resolver: zodResolver(leadSchema),
    defaultValues: lead
      ? {
          companyName: lead.companyName,
          website: lead.website,
          niche: lead.niche ?? '',
          city: lead.city ?? '',
          country: lead.country ?? '',
          contactName: lead.contactName ?? '',
          contactEmail: lead.contactEmail ?? '',
          phone: lead.phone ?? '',
          notes: lead.notes ?? '',
        }
      : {},
  });

  const onSubmit = (data: LeadFormData) => {
    const payload = {
      ...data,
      niche: data.niche || undefined,
      city: data.city || undefined,
      country: data.country || undefined,
      contactName: data.contactName || undefined,
      contactEmail: data.contactEmail || undefined,
      phone: data.phone || undefined,
      notes: data.notes || undefined,
    };

    if (lead) {
      updateLead(
        { id: lead.id, dto: payload },
        {
          onSuccess: () => { toast({ title: '✓ Lead mis à jour' }); onSuccess(); },
          onError: (err) => toast({
            title: 'Erreur',
            description: serverMessage(err, 'Impossible de mettre à jour le lead. Réessayez.'),
            variant: 'destructive',
          }),
        },
      );
    } else {
      createLead(
        { ...payload, source: LeadSource.MANUAL },
        {
          onSuccess: () => { toast({ title: '✓ Lead créé' }); onSuccess(); },
          onError: (err) => toast({
            title: 'Erreur',
            description: serverMessage(err, 'Impossible de créer le lead. Réessayez.'),
            variant: 'destructive',
          }),
        },
      );
    }
  };

  const isPending = creating || updating;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Nom de l'entreprise *</Label>
          <Input {...register('companyName')} placeholder="Boulangerie Martin" />
          {errors.companyName && <p className="text-xs text-destructive">{errors.companyName.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Site web *</Label>
          <Input {...register('website')} placeholder="https://exemple.fr" />
          {errors.website && <p className="text-xs text-destructive">{errors.website.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Niche</Label>
          <Input {...register('niche')} placeholder="ex. artisan, e-commerce" />
        </div>
        <div className="space-y-1">
          <Label>Ville</Label>
          <Input {...register('city')} placeholder="ex. Paris, Lyon" />
        </div>
        <div className="space-y-1">
          <Label>Pays</Label>
          <Input {...register('country')} placeholder="ex. France" />
        </div>
        <div className="space-y-1">
          <Label>Nom du contact</Label>
          <Input {...register('contactName')} placeholder="Jeanne Dupont" />
        </div>
        <div className="space-y-1">
          <Label>Email du contact</Label>
          <Input {...register('contactEmail')} placeholder="jeanne@exemple.fr" />
          {errors.contactEmail && <p className="text-xs text-destructive">{errors.contactEmail.message}</p>}
        </div>
        <div className="space-y-1">
          <Label>Téléphone</Label>
          <Input {...register('phone')} placeholder="06 12 34 56 78" />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Notes</Label>
        <Textarea {...register('notes')} placeholder="Contexte, points importants…" rows={3} />
      </div>
      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? 'Enregistrement…' : lead ? 'Mettre à jour le lead' : 'Créer le lead'}
      </Button>
    </form>
  );
}
